// ===== Patternflow pattern =====
// Title:   Shadow Transit
// Family:  transit
// Idea:    Jupiter's day side from a spacecraft closing in, a flattened ball of belts and zones that each slide round at the speed of their own wind with the Great Red Spot rolling in its pale hollow, while the four Galilean moons cross in front with their shadows: the shadow lands on the cloud tops ahead of or behind its moon by the Sun's angle, crisp and black for Io and a soft grey smudge for far Callisto, because the Sun's disc blurs a shadow more the farther its moon is.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the triple shadow transit of Io, Europa and Callisto that Hubble took on 24 January 2015 and the Voyager and Cassini approach films of the turning planet (from memory, not checked); belt and zone latitudes, the jet speeds, the Red Spot, Oval BA, the string of pearls and the festoons are from memory and rounded, the winds sped up twelvefold against the spin so the jets show; moons at three times their size, their orbits and periods from memory, umbra and penumbra from the Sun's half-degree-tenth at Jupiter; the flattening 0.065; the methane band at 889 nm where the high haze over the Red Spot and the poles shines and the limb brightens; original, pattern round 404
// Round:   404
// ===============================
// @matrix 64x128
// @knobs Sun=0..1, Tilt=-60..60, Methane=0..1, Unrest=-1..1
//
// Knob 1: Sun. Where the Sun stands from you. At 0 it is nearly behind you, about twelve degrees off, so the whole face is lit and each shadow falls just beside its moon; at the middle the Sun is off to the side and the planet is half lit with long shadows near the terminator; at 1 the Sun is behind the planet and only a thin crescent is lit.
// Knob 2: Tilt. How far above or below the equator you are, in degrees. At 2, where it opens, the belts run straight and the moons cross the face; toward 60 the north pole tips toward you, the belts bow into arcs and the moons pass below the planet; toward -60 the south pole does the same.
// Knob 3: Methane. The light you look in. At 0 it is visible light, cream zones and brown belts; toward 1 it is the methane band, where the deep clouds go dark and only the high haze shines: the Red Spot and the polar hoods light up, the limb brightens and the moons stand out bright.
// Knob 4: Unrest. How stirred the belts are. At -1 the South Equatorial Belt has faded to a pale zone and the Red Spot stands alone and deep red; at 0 it is ordinary Jupiter; at 1 the belts are dark and torn with bright plumes and the festoons are heavy.

const W = 64;
const H = 128;
const NLAT = 96; // texture rows, pole to pole
const NLON = 128; // texture columns round the planet
const RE8 = 226; // the equatorial radius in eighths of an LED at the middle of the drift, 28 LEDs
const NCLS = 8;
const NMOON = 4;
const HRATE = 720; // Jupiter milliseconds a real millisecond: an hour in five seconds
const EXAG = 12; // the winds against the spin, sped up

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated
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

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// z of the unit sphere by r squared in 1/1024, Q14
const ZT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) ZT[i] = isqrt((2047 - 2 * i) * 131072);

// latitude as a texture row in Q8 by the sine of latitude (Q14) over 16, found by bisecting the sine
const ASN = new Int32Array(2049);
for (let j = 0; j <= 2048; j++) {
  const s = j * 16 - 16384;
  let lo = -65536;
  let hi = 65536;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sinA(m) <= s) lo = m;
    else hi = m;
  }
  let r = (((lo + 65536) * 768) >> 12) - 128;
  if (r < 0) r = 0;
  if (r > (NLAT - 1) * 256) r = (NLAT - 1) * 256;
  ASN[j] = r;
}

// the angle of a ratio q/1024 up to one, in 1/65536 of a turn, by bisecting tangent = q/1024
const ATN = new Int32Array(1026);
for (let q = 0; q <= 1025; q++) {
  let lo = 0;
  let hi = 32768;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sinA(m) * 1024 <= q * cosA(m)) lo = m;
    else hi = m;
  }
  ATN[q] = lo >> 2;
}
// the reciprocal of a whole number in Q24, so that a ratio is one multiply
const NRCP = 2112;
const RCP = new Int32Array(NRCP);
for (let i = 1; i < NRCP; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (x, y) in 1/65536 of a turn; x and y within +-16700, the limb's soft edge included
function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const r = (ay * RCP[(ax >> 3) + 1]) >> 11; // ay/ax in Q16
    const q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

// smoothstep over 256
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;

// the colour classes of the latitudes
const POLAR = 0, TEMP = 1, NEB = 2, EZ = 3, SEB = 4, GRS = 5, STB = 6, PEARL = 7;

// bands north to south: top and bottom latitude in tenths of a degree, base level, class, texture strength
const BANDS = [
  900, 540, 105, POLAR, 46,
  540, 470, 140, TEMP, 30,
  470, 420, 168, TEMP, 20,
  420, 380, 96, TEMP, 30,
  380, 310, 190, TEMP, 18,
  310, 245, 104, TEMP, 30,
  245, 185, 200, TEMP, 14,
  185, 80, 70, NEB, 40,
  80, 0, 206, EZ, 16,
  0, -70, 214, EZ, 14,
  -70, -105, 94, SEB, 36,
  -105, -135, 142, SEB, 36,
  -135, -175, 84, SEB, 40,
  -175, -265, 206, GRS, 14,
  -265, -330, 108, STB, 30,
  -330, -385, 194, STB, 16,
  -385, -430, 120, PEARL, 24,
  -430, -520, 150, TEMP, 26,
  -520, -900, 105, POLAR, 46,
];
// winds by latitude band, m/s eastward against the spin: top latitude (tenths) and speed, down to -900
const WINDS = [
  900, 0, 540, 15, 470, -10, 420, 25, 380, -15, 310, 40, 260, 150, 215, -25, 185, 15, 100, 105,
  0, 70, -70, 25, -150, -3, -300, 30, -370, -15, -450, 20, -520, 0,
];

// colour ramps, visible: knots of level and r, g, b per class
const RV = [
  [0, 40, 44, 58, 100, 92, 96, 112, 170, 150, 150, 160, 255, 205, 205, 210],
  [0, 70, 48, 34, 90, 130, 95, 68, 170, 205, 180, 140, 255, 240, 228, 200],
  [0, 60, 30, 22, 70, 120, 64, 40, 140, 175, 120, 80, 200, 225, 200, 165, 255, 245, 238, 222],
  [0, 50, 62, 86, 90, 110, 120, 135, 170, 220, 190, 140, 215, 242, 230, 200, 255, 250, 246, 232],
  [0, 60, 34, 24, 85, 130, 82, 55, 150, 190, 150, 110, 210, 235, 220, 190, 255, 245, 238, 220],
  [0, 70, 44, 30, 110, 150, 110, 80, 175, 238, 226, 200, 205, 240, 215, 180, 235, 228, 140, 90, 255, 215, 95, 60],
  [0, 66, 44, 32, 110, 140, 105, 78, 190, 232, 220, 196, 255, 230, 150, 105],
  [0, 60, 52, 48, 120, 150, 135, 120, 200, 225, 220, 210, 255, 252, 252, 250],
];
// methane band: knots of level and brightness per class
const RM = [
  [0, 110, 255, 170],
  [0, 18, 255, 70],
  [0, 10, 255, 55],
  [0, 30, 255, 105],
  [0, 12, 255, 55],
  [0, 15, 175, 60, 205, 120, 255, 250],
  [0, 15, 190, 65, 255, 160],
  [0, 25, 255, 110],
];

function knot(arr, stride, v, c) {
  let k = 0;
  while (k + stride < arr.length && arr[k + stride] <= v) k += stride;
  if (k + stride >= arr.length) return arr[k + c];
  const v0 = arr[k];
  const v1 = arr[k + stride];
  return arr[k + c] + (((arr[k + stride + c] - arr[k + c]) * (v - v0)) / (v1 - v0) | 0);
}
// the methane picture's colour by its level: deep indigo where little light comes back, white where the haze shines
const MTK = [0, 0, 0, 0, 60, 28, 32, 72, 120, 86, 96, 150, 185, 178, 184, 226, 255, 255, 252, 255];
const MTC = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) for (let ch = 0; ch < 3; ch++) MTC[i * 3 + ch] = knot(MTK, 4, i, ch + 1);
const RVR = new Int32Array(NCLS * 64 * 3);
const RMR = new Int32Array(NCLS * 64);
for (let c = 0; c < NCLS; c++)
  for (let i = 0; i < 64; i++) {
    const v = i * 4 + 2;
    for (let ch = 0; ch < 3; ch++) RVR[(c * 64 + i) * 3 + ch] = knot(RV[c], 4, v, ch + 1);
    RMR[c * 64 + i] = knot(RM[c], 2, v, 1);
  }

// unrest per class: gain (Q8) and shift at -1, then at +1. At -1 the South Equatorial Belt fades to a
// zone and the Red Spot deepens; at +1 the belts darken, their bright plumes and the festoons stand out
const UNR = [
  200, 12, 300, -16, // polar
  130, 42, 430, -42, // temperate
  140, 62, 480, -64, // north equatorial belt
  130, 22, 520, -64, // equatorial zone
  48, 150, 500, -72, // south equatorial belt
  256, 0, 290, -12, // Red Spot rows
  150, 42, 440, -42, // south temperate belt
  200, 16, 360, -18, // pearls
];

// The spacecraft's drift: Sun, tilt, roll, exposure and size, each a slow wave. A turn of 1024 takes
// 2^30 / k ms: 83, 124, 62, 41 and 113 s. The planet turns once in 49.6 s, and none of these comes
// back near where it was after one to four turns, so the same face never meets the same view.
const DK = [12937, 8659, 17318, 26188, 9502];
const DA = [7000, 5120, 9600, 24, 128];
const DPH = [768, 0, 0, 0, 0];
// the weather's rates per class, chosen the same way: 31 to 125 seconds
const WKK = [34637, 30246, 25873, 17896, 13094, 8874, 8556, 12707];
// the longitude wave per class: waves round the planet and size
const LONG = [1, 20, 1, 30, 2, 26, 3, 18, 1, 40, 1, 0, 1, 36, 2, 20];
// how far each class's level wanders with the weather
const WA = [21, 36, 45, 30, 48, 12, 39, 27];

// shading by the cosine of the Sun's angle (Q14 over 16): visible, close to Lambert; methane, softer
const SHV = new Int32Array(1025);
const SHM = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  // mu^1.1 as mu * (1 - 0.1 ln(1/mu)) is near enough, done with a square root blend
  const mu = i; // Q10
  const sq = isqrt(mu * 1024); // sqrt in Q10
  SHV[i] = (((mu * 230 + ((mu * mu) >> 10) * 26) >> 10) * 255) >> 8;
  SHM[i] = (sq * 255) >> 10;
}
// methane limb brightening by the cosine of the view angle (Q14 over 16): 0.75 mu^-0.75, Q8, capped at 2.6
const LBM = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const s2 = isqrt((i > 16 ? i : 16) * 1024);
  const s4 = isqrt(s2 * 1024);
  const pr = (s2 * s4) >> 10;
  const v = Math.floor((192 * 1024) / pr);
  LBM[i] = v > 666 ? 666 : v < 192 ? 192 : v;
}
// a shadow's darkness from the umbra edge (0) to the penumbra edge (256)
const SHD = new Int32Array(257);
for (let i = 0; i <= 256; i++) SHD[i] = 256 - SM[i];

// the moons: orbit radius (Q10 of Jupiter's radius), turns per Jupiter ms (Q32, Q8), radius x3 (Q14), penumbra half-width (Q14), colour
const MA = [6047, 9622, 15350, 27003];
const MK = [7193, 3583, 1779, 763];
const MR = [1253, 1077, 1809, 1657];
const MP = [214, 367, 612, 1111];
const MC = [240, 208, 110, 232, 226, 214, 176, 164, 150, 118, 106, 96];
const KROT = 30773; // the spin, turns per Jupiter ms, Q32 then Q8

// a smooth lattice noise round the planet: column cell cc (divides 128), row cell cr
function vn(c, r, cc, cr, s) {
  const nc = NLON / cc;
  const gc = (c / cc) | 0;
  const fc = (((c - gc * cc) * 256) / cc) | 0;
  const gr = (r / cr) | 0;
  const fr = (((r - gr * cr) * 256) / cr) | 0;
  const c1 = (gc + 1) % nc;
  const a = hash(gc, gr, s) & 255;
  const b = hash(c1, gr, s) & 255;
  const d = hash(gc, gr + 1, s) & 255;
  const e = hash(c1, gr + 1, s) & 255;
  const wc = SM[fc];
  const wr = SM[fr];
  const top = a + (((b - a) * wc) >> 8);
  const bot = d + (((e - d) * wc) >> 8);
  return top + (((bot - top) * wr) >> 8);
}
// a soft oval in columns and tenths of a degree: 256 at the middle, 0 at its edge q=256
function oval(dc8, dl, ac8, al) {
  const q = (((dc8 * dc8) / ((ac8 * ac8) >> 8)) | 0) + (((dl * dl * 256) / (al * al)) | 0);
  return q;
}
const wrap = (d) => ((((d + 64 * 256) % (128 * 256)) + 128 * 256) % (128 * 256)) - 64 * 256;

function newState() {
  return {
    built: false,
    first: true,
    seed: 0,
    tex: new Uint8Array(NLAT * NLON),
    cls: new Int32Array(NLAT),
    rmean: new Int32Array(NLAT),
    krow: new Int32Array(NLAT),
    acc: new Uint32Array(NLAT),
    mth: new Uint32Array(NMOON),
    tr: 0,
    tms: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    t0: 0, re8: RE8, ex: 256,
    wD: new Int32Array(NCLS),
    // per frame
    cb: 16384, sb: 0, sx: 16384, sy: 0, cr: 16384, sr: 0, invb: 16384, cx8: 256, cy8: 512,
    m8: 0, ramp: new Int32Array(NCLS * 64 * 3), gainc: new Int32Array(NCLS), shiftc: new Int32Array(NCLS),
    off: new Int32Array(NLAT),
    mu: new Int32Array(NMOON), mv: new Int32Array(NMOON), md: new Int32Array(NMOON), mvis: new Int32Array(NMOON),
    mlit: new Int32Array(NMOON * 3),
    shOn: new Int32Array(NMOON), shE: new Int32Array(NMOON), shU2: new Int32Array(NMOON), shP2: new Int32Array(NMOON), shInv: new Int32Array(NMOON),
    shX0: new Int32Array(NMOON), shX1: new Int32Array(NMOON), shY0: new Int32Array(NMOON), shY1: new Int32Array(NMOON),
    e1x: 0, e1y: 16384, ssx: 0, ssy: 0, ssz: 16384,
    bx0: new Int32Array(NMOON), bx1: new Int32Array(NMOON), by0: new Int32Array(NMOON), by1: new Int32Array(NMOON),
  };
}

function bandOf(l10) {
  let k = 0;
  while (k + 5 < BANDS.length && BANDS[k + 1] >= l10) k += 5;
  return k;
}

function buildTexture(st) {
  const s = st.seed;
  const tex = st.tex;
  // the band each row falls in, its base level, its class
  const lat = new Int32Array(NLAT);
  for (let r = 0; r < NLAT; r++) lat[r] = ((r * 1875 + 937) / 100 | 0) - 900;
  for (let r = 0; r < NLAT; r++) {
    const k = bandOf(lat[r]);
    st.cls[r] = BANDS[k + 3];
  }
  const grsC = (hash(1, 1, s) & 127) * 256; // columns in Q8
  const baC = (hash(1, 2, s) & 127) * 256;
  // the base level and texture strength at a latitude (tenths), blended across 1.9 degrees at band edges
  const baseAt = (l) => {
    const k = bandOf(l);
    let base = BANDS[k + 2];
    const bot = BANDS[k + 1];
    const top = BANDS[k];
    if (l - bot < 19 && k + 5 < BANDS.length) base += ((BANDS[k + 7] - base) * (((19 - (l - bot)) * 128) / 19 | 0)) >> 8;
    if (top - l < 19 && k >= 5) base += ((BANDS[k - 3] - base) * (((19 - (top - l)) * 128) / 19 | 0)) >> 8;
    return base;
  };
  for (let r = 0; r < NLAT; r++) {
    const l = lat[r];
    const k = bandOf(l);
    const amp = BANDS[k + 4];
    const cl = BANDS[k + 3];
    let sum = 0;
    for (let c = 0; c < NLON; c++) {
      // the band edges wander a degree or two north and south along the belt
      const lw = l + (((vn(c, r, 16, 6, s + 31) - 128) * 30) >> 7) + (((vn(c, r, 4, 2, s + 32) - 128) * 12) >> 7);
      // each belt is darker over some longitudes than others: one or two waves round the planet
      const lk = LONG[cl * 2];
      const base = baseAt(lw) + ((SIN[(c * lk * 8 + (hash(k, 7, s) & 1023)) & 1023] * LONG[cl * 2 + 1]) >> 14);
      let v;
      if (cl === POLAR) {
        v = base + (((vn(c, r, 8, 2, s + 11) - 128) * amp) >> 7) + (((vn(c, r, 4, 1, s + 12) - 128) * amp) >> 8);
      } else {
        // streaks: long in longitude, thin in latitude
        v = base + (((vn(c, r, 16, 2, s + 13) - 128) * amp * 3) >> 8) + (((vn(c, r, 8, 1, s + 14) - 128) * amp) >> 7) + (((vn(c, r, 4, 1, s + 15) - 128) * amp) >> 7);
      }
      const c8 = c * 256;
      // the Red Spot and its pale hollow
      if (l < -140 && l > -300) {
        const q = oval(wrap(c8 - grsC), l + 222, 921, 58);
        if (q < 256) v = 222 + ((32 * (256 - q)) >> 8);
        else if (q < 520) {
          const w = q < 330 ? 256 : ((520 - q) * 256) / 190 | 0;
          const hv = 188;
          if (v < hv) v += ((hv - v) * w) >> 8;
        }
        // the turbulent wake west of the spot in the South Equatorial Belt
        const dw = wrap(grsC - c8);
        if (l > -180 && l < -70 && dw > 0 && dw < 30 * 256) {
          const fade = 256 - ((dw / 30) | 0);
          v += (((vn(c, r, 4, 1, s + 21) - 128) * fade) >> 7) | 0;
        }
      }
      // Oval BA
      if (l < -290 && l > -370) {
        const q = oval(wrap(c8 - baC), l + 330, 435, 22);
        if (q < 256) v = 214 + ((18 * (256 - q)) >> 8);
        else if (q < 400) v += ((188 - v) * ((400 - q) * 256 / 144 | 0)) >> 9;
      }
      // the string of pearls
      if (l < -385 && l > -425) {
        for (let p = 0; p < 8; p++) {
          const pc = ((p * 16 + (hash(p, 3, s) & 3)) * 256 + (hash(1, 3, s) & 4095)) % (128 * 256);
          const q = oval(wrap(c8 - pc), l + 405, 256, 13);
          if (q < 256) v += ((250 - v) * (256 - q)) >> 8;
        }
      }
      // barges, dark red ovals on the north edge of the North Equatorial Belt
      if (l > 140 && l < 190) {
        for (let p = 0; p < 4; p++) {
          const pc = (hash(p, 4, s) & 32767) % (128 * 256);
          const q = oval(wrap(c8 - pc), l - 165, 2 * 256, 15);
          if (q < 256) v -= (v - 22) * (256 - q) >> 8;
        }
      }
      // white rifts inside the North Equatorial Belt, leaning
      if (l > 95 && l < 170) {
        for (let p = 0; p < 3; p++) {
          const pc = (hash(p, 5, s) & 32767) % (128 * 256);
          const q = oval(wrap(c8 - pc) + (l - 130) * 40, l - 130, 6 * 256, 11);
          if (q < 256) v += ((200 - v) * (256 - q)) >> 8;
        }
      }
      // festoons: dark blue-grey plumes from hot spots on the belt's south edge, trailing west into the zone
      if (l > -20 && l < 100) {
        for (let p = 0; p < 11; p++) {
          const pc = ((p * 128 * 256) / 11 | 0) + (hash(p, 6, s) & 1023);
          const down = 90 - l; // tenths below the root
          const fc = pc - down * 20 - ((down * down) >> 4);
          const d = wrap(c8 - fc);
          const wd = 300 + down * 2;
          if (d > -3 * wd && d < 3 * wd) {
            const ad = d < 0 ? -d : d;
            const w = ad < wd ? 256 - ((ad * ad) / ((wd * wd) >> 8) | 0) : 0;
            const fade = down < 0 ? 256 + down * 12 : 256 - ((down * 256) / 115 | 0);
            if (w > 0 && fade > 0) v -= (((150 * w) >> 8) * fade) >> 8;
          }
          // the hot spot at the root
          const q = oval(wrap(c8 - pc), l - 75, 2 * 256, 13);
          if (q < 256) v -= (150 * (256 - q)) >> 8;
        }
      }
      // the ribbon: a wavy dark line on the jet at 24 north
      if (l > 205 && l < 290) {
        const lc = 245 + ((SIN[(c * 7 * 8 + (s & 1023)) & 1023] * 12) >> 14);
        const dl = l - lc;
        const adl = dl < 0 ? -dl : dl;
        if (adl < 10) v -= (80 * (10 - adl)) / 10 | 0;
      }
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      tex[r * NLON + c] = v;
      sum += v;
    }
    st.rmean[r] = (sum / NLON) | 0;
  }
  // each row's spin with its wind, turns per Jupiter ms in Q32, Q8
  for (let r = 0; r < NLAT; r++) {
    const l = lat[r];
    let k = 0;
    while (k + 2 < WINDS.length && WINDS[k + 2] >= l) k += 2;
    const u = WINDS[k + 1];
    const a8 = ((l * 262144) / 3600) | 0;
    let cl = cosA(a8);
    if (cl < 2000) cl = 2000;
    const dk = ((u * EXAG * KROT) / 12600) | 0;
    st.krow[r] = KROT + (((dk * 16384) / cl) | 0);
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  buildTexture(st);
  // turn the planet so the Red Spot is just left of the middle, coming round
  const grsC = (hash(1, 1, st.seed) & 127) * 256;
  const rot0 = ((((-5097 - grsC * 2) & 65535) * 65536) + (rnd() & 4095)) >>> 0;
  for (let r = 0; r < NLAT; r++) st.acc[r] = rot0;
  // Io mid-transit with its shadow on the disc, Europa's shadow beside it, the outer two anywhere
  st.mth[0] = 53687091; // 4.5 degrees
  st.mth[1] = 107374182; // 9 degrees
  st.mth[2] = rnd();
  st.mth[3] = rnd();
  st.tms = 20000 + (rnd() & 8191);
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < -60 ? -60 : kv[1] > 60 ? 60 : kv[1];
  const k3 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 64);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.t0 = t;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  // the spacecraft drifts, and the belts darken and fade, each on a slow wave of its own
  const dt0 = (t - st.t0) >>> 0;
  const wv = (j) => (SIN[((Math.imul(DK[j], dt0) >>> 20) + DPH[j]) & 1023] * DA[j]) >> 14;
  const dS = wv(0) + DA[0];
  const dT = wv(1);
  const dR = wv(2);
  for (let c = 0; c < NCLS; c++) st.wD[c] = (SIN[((Math.imul(WKK[c], dt0) >>> 20) + c * 131) & 1023] * WA[c]) >> 10;
  // the Sun: 12 to 140 degrees from behind you
  let aS = 8738 + ((st.k1s * 93207) >> 12) + dS;
  if (aS < 2200) aS = 2200;
  if (aS > 109000) aS = 109000;
  st.sx = cosA(aS);
  st.sy = sinA(aS);
  st.e1x = -st.sy;
  st.e1y = st.sx;
  // your latitude above the equator
  let aT = ((st.k2s * 728) >> 6) + dT;
  if (aT > 51000) aT = 51000;
  if (aT < -51000) aT = -51000;
  st.cb = cosA(aT);
  st.sb = sinA(aT);
  // the flattening seen from that latitude: 1/(1 - 0.0649 cos^2)
  const c2 = (st.cb * st.cb) >> 14;
  st.invb = Math.floor((16384 * 16384) / (16384 - ((c2 * 1063) >> 14)));
  st.cr = cosA(dR);
  st.sr = sinA(dR);
  st.ex = 256 + wv(3);
  st.re8 = RE8 + (wv(4) >> 4);
  // the Sun in screen terms for the moons' own shading
  st.ssx = st.sy;
  st.ssy = -((st.sx * st.sb) >> 14);
  st.ssz = (st.sx * st.cb) >> 14;
  // the light: visible to methane
  st.m8 = st.k3s >> 4;
  // unrest: per class, a gain about the row mean (Q8) and a shift, from the -1 and +1 ends
  const u = st.k4s; // Q12, -4096..4096
  for (let c = 0; c < NCLS; c++) {
    const j = c * 4 + (u < 0 ? 0 : 2);
    const au = u < 0 ? -u : u;
    st.gainc[c] = 256 + (((UNR[j] - 256) * au) >> 12);
    st.shiftc[c] = ((UNR[j + 1] * au) >> 12) + (st.wD[c] >> 4);
  }
  // the ramps for this mix of visible and methane light
  const m8 = st.m8;
  for (let i = 0; i < NCLS * 64; i++) {
    const lm = RMR[i];
    for (let ch = 0; ch < 3; ch++) {
      const vv = RVR[i * 3 + ch];
      const mm = MTC[lm * 3 + ch];
      st.ramp[i * 3 + ch] = (vv * (256 - m8) + mm * m8) >> 8;
    }
  }
  // the clock: each row turns with the spin and its wind, each moon on its orbit
  const jms = ms * HRATE;
  for (let r = 0; r < NLAT; r++) {
    const k = st.krow[r];
    st.acc[r] = (st.acc[r] + jms * (k >> 8) + ((jms * (k & 255)) >> 8)) >>> 0;
    st.off[r] = st.acc[r] >>> 16;
  }
  for (let m = 0; m < NMOON; m++) {
    const k = MK[m];
    st.mth[m] = (st.mth[m] + jms * (k >> 8) + ((jms * (k & 255)) >> 8)) >>> 0;
    const th = st.mth[m] >>> 14; // a8
    const mx = (MA[m] * cosA(th)) >> 14; // Q10
    const my = (MA[m] * sinA(th)) >> 14;
    // on the screen before the roll, Q14
    st.mu[m] = my << 4;
    st.mv[m] = -((mx * st.sb) >> 14) << 4;
    st.md[m] = (mx * st.cb) >> 14;
    // how much sunlight reaches it past Jupiter's shadow
    const ms2 = (mx * st.sx + my * st.sy) >> 14; // along the Sun, Q10
    const mp = (mx * st.e1x + my * st.e1y) >> 14; // across it, Q10
    const amp = mp < 0 ? -mp : mp;
    let lit = 256;
    if (ms2 < 0) {
      const edge = (MR[m] >> 4) + 16; // the moon's own size makes the fade
      if (amp < 1024 - edge) lit = 0;
      else if (amp < 1024 + edge) lit = ((amp - (1024 - edge)) * 256) / (2 * edge) | 0;
    }
    st.mvis[m] = lit;
    // its shadow on the cloud tops
    st.shOn[m] = 0;
    if (ms2 > 0 && amp < 1024 + (MP[m] >> 4) + (MR[m] >> 4) + 16) {
      st.shOn[m] = 1;
      st.shE[m] = mp << 4; // across the Sun, Q14
      const ru = MR[m] - MP[m];
      const rp = MR[m] + MP[m];
      st.shU2[m] = ru > 0 ? ru * ru : 0;
      st.shP2[m] = rp * rp;
      st.shInv[m] = Math.floor(16777216 / ((st.shP2[m] - st.shU2[m]) >> 8));
      // where it lands, for a box on the screen
      const pe = mp << 4;
      const ape = pe < 0 ? -pe : pe;
      const ps = ape < 16384 ? isqrt(268435456 - pe * pe) : 0; // along the Sun
      const px = (pe * st.e1x + ps * st.sx) >> 14;
      const py = (pe * st.e1y + ps * st.sy) >> 14;
      const su = py;
      const sv = -((px * st.sb) >> 14);
      // to LED coordinates through the roll
      const dx8 = (((su * st.cr - sv * st.sr) >> 14) * st.re8) >> 14;
      const dy8 = (((su * st.sr + sv * st.cr) >> 14) * st.re8) >> 14;
      const ex = st.cx8 + dx8;
      const ey = st.cy8 - dy8;
      const mu0 = ps; // the Sun's height there
      let half = ((rp * st.re8) >> 14) * 3; // eighths
      if (mu0 < 8000) half = (((half * 16384) / (mu0 < 2000 ? 2000 : mu0)) | 0) >> 1;
      half += 24;
      st.shX0[m] = (ex - half) >> 3;
      st.shX1[m] = (ex + half) >> 3;
      st.shY0[m] = (ey - half) >> 3;
      st.shY1[m] = (ey + half) >> 3;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const tex = st.tex;
  const cb = st.cb, sb = st.sb, sx = st.sx, sy = st.sy, cr = st.cr, sr = st.sr, invb = st.invb;
  const e1x = st.e1x, e1y = st.e1y;
  const m8 = st.m8;
  const ramp = st.ramp;
  const re8 = st.re8;
  // the moons on the screen this frame, Q14 before the roll, which are anywhere near, and a box round
  // each on the panel: back through the roll to eighths of a LED, a LED and a half past its soft edge
  const near = [];
  const bx0 = st.bx0, bx1 = st.bx1, by0 = st.by0, by1 = st.by1;
  for (let m = 0; m < NMOON; m++) {
    const mu = st.mu[m];
    const mv = st.mv[m];
    if (mu > -22000 && mu < 22000 && mv > -40000 && mv < 40000 && st.mvis[m] > 0) {
      near.push(m);
      const ex8 = st.cx8 + ((((mu * cr - mv * sr) >> 14) * re8) >> 14);
      const ey8 = st.cy8 - ((((mu * sr + mv * cr) >> 14) * re8) >> 14);
      const h8 = (((MR[m] + 282) * re8) >> 14) + 12;
      bx0[m] = (ex8 - h8) >> 3;
      bx1[m] = (ex8 + h8) >> 3;
      by0[m] = (ey8 - h8) >> 3;
      by1[m] = (ey8 + h8) >> 3;
    }
  }
  // the disc reaches no farther than its soft edge, 1.0175 radii, and a LED more
  const rb8 = ((re8 * 1042) >> 10) + 8;
  const step = (8 * 64 * 16384) / re8 | 0;
  const du = (step * cr) >> 14;
  const dv = -((step * sr) >> 14);
  for (let y = 0; y < H; y++) {
    // only the LEDs the disc or a moon can reach are drawn; the rest stay as the frame starts, dark
    const dyc = y * 8 + 4 - st.cy8;
    let lo = W;
    let hi = -1;
    if (dyc > -rb8 && dyc < rb8) {
      const hw = isqrt(rb8 * rb8 - dyc * dyc);
      lo = ((st.cx8 - hw) >> 3) - 1;
      hi = ((st.cx8 + hw) >> 3) + 1;
    }
    let mRow = 0;
    for (let n = 0; n < near.length; n++) {
      const m = near[n];
      if (y < by0[m] || y > by1[m]) continue;
      mRow |= 1 << m;
      if (bx0[m] < lo) lo = bx0[m];
      if (bx1[m] > hi) hi = bx1[m];
    }
    if (lo < 0) lo = 0;
    if (hi > W - 1) hi = W - 1;
    if (hi < lo) continue;
    const dy8 = -dyc;
    const dx80 = 4 - st.cx8;
    // U, V in Q20 of the radius, after the roll
    let U = ((((dx80 * cr + dy8 * sr) >> 8) * 16384) / re8 | 0) + lo * du;
    let V = ((((-dx80 * sr + dy8 * cr) >> 8) * 16384) / re8 | 0) + lo * dv;
    let shRow = 0;
    for (let m = 0; m < NMOON; m++) if (st.shOn[m] && y >= st.shY0[m] && y <= st.shY1[m]) shRow |= 1 << m;
    for (let x = lo; x <= hi; x++, U += du, V += dv) {
      const u = U >> 6;
      const v0 = V >> 6;
      const v = (v0 * invb) >> 14;
      // far from the planet the squares would overflow; nothing there but the moons
      const ri = u > 20000 || u < -20000 || v > 20000 || v < -20000 ? 2048 : (u * u + v * v) >> 18;
      let r = 0, g = 0, b = 0;
      let planet = 0; // coverage, 0..256
      if (ri < 1060) {
        planet = ri < 990 ? 256 : ((1060 - ri) * 256) / 70 | 0;
        const z = ri < 1024 ? ZT[ri] : 0;
        const px = (z * cb - v * sb) >> 14;
        const pz = (v * cb + z * sb) >> 14;
        const mu0 = (px * sx + u * sy) >> 14;
        if (mu0 > 0) {
          let pzc = pz < -16384 ? -16384 : pz > 16384 ? 16384 : pz;
          const lq = ASN[(pzc + 16384) >> 4];
          const lon = atan2q(u, px);
          const r0 = lq >> 8;
          const fr = lq & 255;
          const r1 = r0 + 1 < NLAT ? r0 + 1 : r0;
          const la = (lon - st.off[r0]) & 65535;
          const lb = (lon - st.off[r1]) & 65535;
          const ca = la >> 9, fa = (la >> 1) & 255;
          const cbb = lb >> 9, fb = (lb >> 1) & 255;
          const ta0 = tex[r0 * NLON + ca], ta1 = tex[r0 * NLON + ((ca + 1) & 127)];
          const tb0 = tex[r1 * NLON + cbb], tb1 = tex[r1 * NLON + ((cbb + 1) & 127)];
          const va = ta0 + (((ta1 - ta0) * fa) >> 8);
          const vb = tb0 + (((tb1 - tb0) * fb) >> 8);
          let tv = va + (((vb - va) * fr) >> 8);
          const rn = fr < 128 ? r0 : r1;
          const cl = st.cls[rn];
          const mean = st.rmean[rn];
          tv = mean + (((tv - mean) * st.gainc[cl]) >> 8) + st.shiftc[cl];
          tv = tv < 0 ? 0 : tv > 255 ? 255 : tv;
          const mi = mu0 >= 16384 ? 1024 : mu0 >> 4; // past the limb the sum runs a little over one
          const shade = (SHV[mi] * (256 - m8) + ((SHM[mi] * LBM[z >> 4]) >> 8) * m8) >> 8;
          let f = (((shade * planet) >> 8) * st.ex) >> 8;
          // moon shadows
          if (shRow) {
            for (let m = 0; m < NMOON; m++) {
              if (!(shRow & (1 << m)) || x < st.shX0[m] || x > st.shX1[m]) continue;
              const pe = (px * e1x + u * e1y) >> 14;
              const dx = pe - st.shE[m];
              const d2 = dx * dx + pz * pz;
              if (d2 >= st.shP2[m]) continue;
              let q = d2 <= st.shU2[m] ? 0 : ((d2 - st.shU2[m]) >> 8) * st.shInv[m] >> 16;
              if (q > 256) q = 256;
              f = (f * (256 - SHD[q])) >> 8;
            }
          }
          const ri3 = (cl * 64 + (tv >> 2)) * 3;
          r = (ramp[ri3] * f) >> 8;
          g = (ramp[ri3 + 1] * f) >> 8;
          b = (ramp[ri3 + 2] * f) >> 8;
        }
      }
      // the moons
      for (let n = 0; mRow && n < near.length; n++) {
        const m = near[n];
        if (!(mRow & (1 << m))) continue;
        const dxm = u - st.mu[m];
        const dym = v0 - st.mv[m];
        const rr = MR[m];
        if (dxm <= -rr - 600 || dxm >= rr + 600 || dym <= -rr - 600 || dym >= rr + 600) continue;
        if (st.md[m] < 0 && planet >= 256) continue;
        const d2 = dxm * dxm + dym * dym;
        const rpad = rr + 282;
        if (d2 >= rpad * rpad) continue;
        // coverage across a one-LED edge, the radius in Q14 against 565 a LED
        const dd = isqrt(d2);
        let cov = ((rr + 282 - dd) * 256) / 565 | 0;
        cov = cov > 256 ? 256 : cov;
        if (st.md[m] < 0) cov = (cov * (256 - planet)) >> 8;
        if (cov <= 0) continue;
        const nx = ((dxm << 8) / rr) | 0;
        const ny = ((dym << 8) / rr) | 0;
        let n2 = 65536 - nx * nx - ny * ny;
        if (n2 < 0) n2 = 0;
        const nz = isqrt(n2);
        let mu0 = (nx * st.ssx + ny * st.ssy + nz * st.ssz) >> 14; // Q8
        if (mu0 < 0) mu0 = 0;
        const lit = (mu0 * st.mvis[m]) >> 8;
        const al = (lit * 230 + 26 * 256) >> 8; // a little earthshine of Jupiter on the night side
        const k = (al * st.ex) >> 8;
        let mr = (MC[m * 3] * k) >> 8, mg = (MC[m * 3 + 1] * k) >> 8, mb = (MC[m * 3 + 2] * k) >> 8;
        if (m8 > 0) {
          const lum = (mr * 77 + mg * 150 + mb * 29) >> 8;
          const li = (lum > 255 ? 255 : lum) * 3;
          mr += ((MTC[li] - mr) * m8) >> 8;
          mg += ((MTC[li + 1] - mg) * m8) >> 8;
          mb += ((MTC[li + 2] - mb) * m8) >> 8;
        }
        r += ((mr - r) * cov) >> 8;
        g += ((mg - g) * cov) >> 8;
        b += ((mb - b) * cov) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
