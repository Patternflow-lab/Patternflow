// ===== Patternflow pattern =====
// Title:   Sodium Tail
// Family:  exosphere
// Idea:    Mercury seen from the side with the Sun below the panel: a grey cratered crescent, and out of its thin air of sodium atoms a yellow tail streaming up the panel, split down the middle by the planet's shadow and fed by two horns that rise from the high latitudes where the solar wind sputters the ground, every atom pushed by sunlight only as hard as its own Doppler shift lifts it out of the Sun's dark sodium line, so the atoms that start moving pull out of the line, glow brighter and run away up the tail, while now and then a meteoroid strike throws up a puff and a burst of solar wind floods the horns.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Mercury's sodium tail as imaged from the ground and by MESSENGER, pushed by radiation pressure that depends on Mercury's radial velocity because the solar sodium D lines are deep absorption lines (Potter, Killen and Morgan, 2002, and Smyth and Marconi, 1995, both from memory and not checked), and the high-latitude sodium enhancements first seen by Potter and Morgan in 1990 and laid to ions sputtering through the magnetospheric cusps, stronger in one hemisphere or the other as the field in the solar wind leans; the meteoroids gather round the apex of the orbit on the dawn side, as the impact models after MESSENGER have it (all from memory and not checked); the solar line is drawn as one Gaussian dip to 8 percent, 6.5 km/s wide, which is this pattern's own; the radius of the planet is 20 LEDs and the escape speed of 4.25 km/s is 15.5 LEDs a second, so the atoms fly about 450 times faster than they do, and Mercury's 176 day solar day is sped up to 250 seconds; sunlight here pushes 2.4 times as hard as the ground pulls, about four times the real push at its strongest, so the tail forms inside the panel; an atom lasts about 9 seconds before sunlight ionizes it, which at that speed-up is near the real hour or two; the surface is invented craters, rays and dark patches on a grey-brown ground, not a map; original, pattern round 413
// Round:   413
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Doppler=-1..1, Wind=-1..1, Meteors=0..1
//
// Knob 1: Phase. Where the camera stands round the planet against the Sun. At -1 it is 50 degrees, a lit gibbous Mercury with the tail running up and away behind it; at 0 it is 110 degrees, a thick crescent with the tail standing up the panel and the planet's shadow down its middle; at 1 it is 165 degrees, a thin bright rim round a black disc, the tail coming straight at the camera as a glow that rings the planet.
// Knob 2: Doppler. Mercury's speed away from the Sun along its orbit, from -10 to 10 km/s. At 1, where it opens, the sodium sits on the bright side of the Sun's dark line, glows and is pushed hard, and the tail is long and bright; at 0 the planet's own sodium sits in the dark of the line, the air round the planet is dim and only the atoms that have started moving brighten as they go; at -1 the atoms are pushed back into the line as they speed up, stall, dim and pile into a short thick tail.
// Knob 3: Wind. How hard the solar wind blows on the cusps and round the terminator. At -1 there are no horns and only a thin tail grows from the glow round the terminator; at 0 two horns rise from about 62 degrees north and south, one brighter than the other as the wind's field leans, and a gust floods them every 25 to 60 seconds; at 1 the horns are thick, slide down toward 46 degrees and the gusts come nearly three times as often.
// Knob 4: Meteors. How often a meteoroid strikes the planet and throws up a puff of hot sodium, round the point of the dawn side heading along the orbit, which faces the camera at the opening. Near 0 a small puff rises over the dark face every two or three seconds; at 1 six a second, each larger, and the face wears a boiling cloud that streams up into the tail.

const W = 64;
const H = 128;
const NP = 5100; // atoms, in three parts of 1700 that step on turn
const PART = 1700;
const RR8 = 102400; // the planet's radius squared, 20 LEDs, in Q8
const VESC = 259890; // the escape speed, 15.5 LEDs a second, in Q24 of an LED a millisecond
const R12 = 83149; // where atoms start: 20.3 LEDs from the centre, in Q12
const GW = 34; // the glow grid: 32 by 64 cells of 2 by 2 LEDs, with a border of one
const GH = 66;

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
  while (x * x <= n) x *= 2;
  let lo = Math.floor(x / 2);
  let hi = x;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of a ratio q/512, in steps of a 4096 turn, from 0 to 512, found by walking the sine
const ATN = new Int32Array(513);
(function () {
  let j = 0;
  for (let q = 0; q <= 512; q++) {
    while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
    let k = j;
    if (j < 512) {
      const e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
      const e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q20
const RCP = new Int32Array(1024);
for (let i = 1; i < 1024; i++) RCP[i] = Math.floor(1048576 / i);
// the angle of (u, v) in steps of a 4096 turn; u and v are Q12, below 8192
function atan2q(v, u) {
  let ax = u < 0 ? -u : u;
  let ay = v < 0 ? -v : v;
  const m = ax > ay ? ax : ay;
  if (m === 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// gravity, 6 LEDs a second squared at the ground: GM over r cubed, by r squared (Q8 of an LED squared),
// an LED squared a step out to 32 LEDs, then 32 LEDs squared a step out to 260; the pull on an atom is its
// offset (Q4) times this, >> 16, in Q24 of an LED a millisecond, each millisecond
const GF = new Int32Array(3200);
for (let i = 0; i < 3200; i++) {
  let r2 = i < 1024 ? i * 256 + 128 : 262144 + (i - 1024) * 8192 + 4096;
  if (r2 < 82944) r2 = 82944; // 18 LEDs: an atom is never this deep, the table stays bounded
  const r4 = isqrt(r2); // Q4
  GF[i] = Math.floor((2517 * 65536 * 4096) / (r2 * r4));
}
// the Sun's sodium D line as an atom sees it, by its speed away from the Sun in quarters of a km/s
// (index 128 is at rest): one dip to 8 percent, 6.5 km/s wide. 256 is the full light; the push and
// the glow both go with it.
const FR = new Int32Array(256);
const FRMID = [
  255, 255, 255, 255, 255, 254, 254, 254, 253, 253, 252, 252, 251, 250, 249, 248, 247, 246, 244, 243, 241, 239, 236,
  234, 231, 228, 225, 221, 218, 213, 209, 204, 199, 194, 188, 182, 176, 170, 163, 156, 149, 141, 134, 126, 118, 110,
  103, 95, 88, 80, 73, 66, 60, 53, 48, 42, 37, 33, 30, 26, 24, 22, 21, 21, 21, 22, 24, 26, 30, 33, 37, 42, 48, 53,
  60, 66, 73, 80, 88, 95, 103, 110, 118, 126, 134, 141, 149, 156, 163, 170, 176, 182, 188, 194, 199, 204, 209, 213,
  218, 221, 225, 228, 231, 234, 236, 239, 241, 243, 244, 246, 247, 248, 249, 250, 251, 252, 252, 253, 253, 254, 254,
  254, 255, 255, 255, 255, 255,
];
for (let i = 0; i < 256; i++) FR[i] = i >= 65 && i < 192 ? FRMID[i - 65] : 256;
// how long an atom lasts before sunlight ionizes it: -ln of a uniform draw, in 1/256
const EXPL = [
  1242, 961, 830, 744, 680, 628, 585, 549, 517, 488, 463, 439, 418, 398, 380, 363, 347, 332, 318, 304, 291, 279, 268,
  256, 246, 236, 226, 216, 207, 198, 190, 181, 173, 166, 158, 151, 144, 137, 130, 124, 117, 111, 105, 99, 93, 87, 82,
  76, 71, 66, 61, 56, 51, 46, 41, 36, 32, 27, 23, 19, 14, 10, 6, 2,
];
// the height of a hemisphere (Q12) over the unit disc, by the disc's radius squared in 1/1024
const SQ1 = new Int32Array(1024);
for (let k = 0; k < 1024; k++) SQ1[k] = isqrt((1024 - k) * 16384);
// the globe: its height (Q12) by the LED's radius squared (Q8 of an LED squared) / 64
const ZT = new Int32Array(1601);
for (let i = 0; i <= 1600; i++) {
  const r2 = i * 64 + 32;
  ZT[i] = r2 >= RR8 ? 0 : isqrt(Math.floor(((RR8 - r2) * 16777216) / RR8));
}
// how much of a LED at the limb the globe covers, Q8, by radius squared from 19 LEDs, 32 a step
const COV = new Int32Array(641);
for (let i = 0; i <= 640; i++) {
  const r4 = isqrt(92416 + i * 32 + 16); // Q4
  let c = 328 - r4; // 20.5 LEDs less the radius, Q4
  c = c < 0 ? 0 : c > 16 ? 16 : c;
  COV[i] = c * 16;
}
// one over the distance from the spin axis (Q12), by |sin latitude| / 16, held at 0.2
const IRH = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const s = i * 16 + 8;
  let rho = isqrt(16777216 - (s > 4096 ? 4096 : s) * (s > 4096 ? 4096 : s));
  if (rho < 820) rho = 820;
  IRH[i] = Math.floor(16777216 / rho);
}
// the glow, in quarters of one fully lit atom, to a level: a soft knee
const TONE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor((255 * i) / (i + 22));
TONE[1] = 0; // a red of 24, which the panel hardly lights
// sodium light on the panel: deep red where it is faint, so the faint tail does not go brown, then
// orange, then the yellow of the D line, a little paler at the core
const RAMP = new Int32Array(256);
(function () {
  const st = [0, 24, 70, 130, 200, 255];
  const cr = [0, 52, 150, 236, 255, 255];
  const cg = [0, 6, 40, 118, 196, 232];
  const cb = [0, 2, 4, 12, 56, 140];
  for (let s = 0; s + 1 < st.length; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      const r = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      const g = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      const b = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
      RAMP[st[s] + i] = r | (g << 8) | (b << 16);
    }
  }
  RAMP[255] = 255 | (232 << 8) | (140 << 16);
})();
// the two at once: the glow straight to its colour
const COL = new Int32Array(1024);
for (let i = 0; i < 1024; i++) COL[i] = TONE[i] > 0 ? RAMP[TONE[i]] : 0;

// the ground: 128 columns of longitude by 64 rows of sin(latitude), one word a cell: albedo, tint
// (128 is neutral, higher bluer), and the slope toward east and toward north in Q7
const MW = 128;
const MH = 64;
const MAP = new Int32Array(MW * MH);
// a crater's height across it by (r / rc)^2 in 1/64, to 2.25: a bowl, a raised rim, a skirt
const PRF = new Int32Array(145);
for (let t = 0; t <= 144; t++) {
  if (t < 64) PRF[t] = -256 + Math.floor((t * 320) / 64);
  else {
    const u = 144 - t; // 80 at the rim, 0 at the skirt's foot
    PRF[t] = Math.floor((u * u * 64) / 6400);
  }
}
function buildMap() {
  const HT = new Int32Array(MW * MH);
  const AL = new Int32Array(MW * MH);
  const TI = new Int32Array(MW * MH);
  // each cell's direction (Q12): x is the spin axis, then the two in the equator
  const QX = new Int32Array(MW * MH);
  const QU = new Int32Array(MW * MH);
  const QD = new Int32Array(MW * MH);
  for (let j = 0; j < MH; j++) {
    const s = (2 * j + 1) * 64 - 4096;
    const rho = isqrt(16777216 - s * s);
    for (let i = 0; i < MW; i++) {
      const a8 = i * 2048 + 1024;
      const k = j * MW + i;
      QX[k] = s;
      QU[k] = (rho * cosA(a8)) >> 14;
      QD[k] = (rho * sinA(a8)) >> 14;
      AL[k] = 150;
      TI[k] = 128;
    }
  }
  // the craters: one basin, a few large, many small; the first five young and rayed
  for (let c = 0; c < 190; c++) {
    const h1 = hash(c, 11, 4133);
    const h2 = hash(c, 12, 4133);
    const h3 = hash(c, 13, 4133);
    const cs = (h1 & 8191) - 4096;
    const crho = isqrt(16777216 - cs * cs);
    const ca = (h2 & 262143) >>> 0;
    const cx = cs;
    const cu = (crho * cosA(ca)) >> 14;
    const cd = (crho * sinA(ca)) >> 14;
    let rc; // the radius in Q12 of a radian
    if (c === 0) rc = 1350;
    else if (c < 12) rc = 480 + (h3 % 340);
    else if (c < 60) rc = 250 + (h3 % 230);
    else rc = 140 + (h3 % 120);
    const young = c >= 1 && c < 6;
    const depth = c === 0 ? 900 : (rc * 3) >> 2; // Q8 of an LED: 0.3 of the radius, twice a real crater's, the basin shallow
    const kk = (cu * cu + cd * cd) >> 12;
    const rc2 = rc * rc; // Q24
    const lim = (rc2 * 9) >> 2; // 2.25 rc^2
    const rayn = 9 + (h3 & 7);
    const rlim = young ? rc2 * 30 : lim;
    for (let k = 0; k < MW * MH; k++) {
      const dot = QX[k] * cx + QU[k] * cu + QD[k] * cd; // Q24
      let ch2 = 2 * (16777216 - dot); // the chord squared, Q24
      if (ch2 >= rlim) continue;
      if (ch2 < 0) ch2 = 0; // the rounded directions can reach a hair past one
      if (ch2 < lim) {
        const t = Math.floor((ch2 * 64) / rc2);
        HT[k] += (PRF[t] * depth) >> 8;
        if (c === 0 && t < 52) {
          AL[k] += 14; // the basin's smooth floor, paler and warmer
          TI[k] -= 10;
        } else if (t < 64) AL[k] -= young ? -46 : 10;
        else if (t < 90) AL[k] += young ? 40 : 8;
      }
      if (young && ch2 >= lim) {
        // the rays: bright streaks out to about five radii, by bearing round the crater
        const dq = dot >> 12;
        const ex = QX[k] - ((cx * dq) >> 12);
        const eu = QU[k] - ((cu * dq) >> 12);
        const ed = QD[k] - ((cd * dq) >> 12);
        // the bearing, in the frame t1 = x cross c, t2 = c cross t1 round the crater's centre
        const p1 = (ed * cu - eu * cd) >> 12;
        const p2 = (ex * kk - ((eu * cu + ed * cd) >> 12) * cx) >> 12;
        const ang = atan2q(p2, p1);
        const bin = (ang * rayn) >> 12;
        const fr = ((ang * rayn) & 4095) >> 4; // 0..255 across the bin
        const hb = hash(c, bin, 4134);
        if ((hb & 3) !== 0) {
          const w = 64 - (((fr - 128) * (fr - 128)) >> 8); // a ray's cross section, 0..64
          const reach = 12 + ((hb >>> 4) & 15); // in units of rc^2 out of 30
          const tt = Math.floor(ch2 / rc2);
          if (w > 0 && tt < reach) AL[k] += (w * (reach - tt) * 70) / (64 * reach) | 0;
        }
      }
    }
  }
  // dark low-reflectance patches and paler plains: a few soft caps
  for (let c = 0; c < 9; c++) {
    const h1 = hash(c, 21, 4133);
    const h2 = hash(c, 22, 4133);
    const cs = (h1 & 8191) - 4096;
    const crho = isqrt(16777216 - cs * cs);
    const ca = (h2 & 262143) >>> 0;
    const cu = (crho * cosA(ca)) >> 14;
    const cd = (crho * sinA(ca)) >> 14;
    const rc = 1200 + ((h1 >>> 16) % 900);
    const rc2 = rc * rc;
    const dark = c < 5;
    for (let k = 0; k < MW * MH; k++) {
      const dot = QX[k] * cs + QU[k] * cu + QD[k] * cd;
      let ch2 = 2 * (16777216 - dot);
      if (ch2 >= rc2) continue;
      if (ch2 < 0) ch2 = 0;
      const t = 256 - Math.floor((ch2 * 256) / rc2);
      const e = (t * t) >> 8;
      if (dark) {
        AL[k] -= (e * 34) >> 8;
        TI[k] += (e * 14) >> 8;
      } else {
        AL[k] += (e * 16) >> 8;
        TI[k] -= (e * 8) >> 8;
      }
    }
  }
  // the slopes from the heights, and the cells packed
  for (let j = 0; j < MH; j++) {
    const s = (2 * j + 1) * 64 - 4096;
    let rho = isqrt(16777216 - s * s);
    if (rho < 400) rho = 400;
    const jn = j < MH - 1 ? j + 1 : j;
    const js = j > 0 ? j - 1 : j;
    for (let i = 0; i < MW; i++) {
      const k = j * MW + i;
      const he = HT[j * MW + ((i + 1) & 127)];
      const hw = HT[j * MW + ((i + 127) & 127)];
      // east: two cells apart are 2 * 2 pi / 128 * 20 * rho LEDs, so the slope in Q7 is the difference times 1043 / rho
      let sl = (((he - hw) * 1043) / rho) | 0;
      // north: two rows apart are 2/32 in sin(latitude), 1.25 / rho LEDs, so the slope is the difference times rho / 10240
      let sb = (((HT[jn * MW + i] - HT[js * MW + i]) * rho * 2) / (10240 * (jn - js))) | 0;
      sl = sl < -127 ? -127 : sl > 127 ? 127 : sl;
      sb = sb < -127 ? -127 : sb > 127 ? 127 : sb;
      let a = AL[k] + ((hash(i, j, 4135) & 15) - 8);
      a = a < 40 ? 40 : a > 255 ? 255 : a;
      let ti = TI[k];
      ti = ti < 100 ? 100 : ti > 160 ? 160 : ti;
      MAP[k] = a | (ti << 8) | ((sl & 255) << 16) | ((sb & 255) << 24);
    }
  }
}
buildMap();

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // the atoms: where (Q12 of an LED), how fast (Q24 of an LED a millisecond), how long left (ms)
    px: new Int32Array(NP), py: new Int32Array(NP), pz: new Int32Array(NP),
    vx: new Int32Array(NP), vy: new Int32Array(NP), vz: new Int32Array(NP),
    life: new Int32Array(NP),
    free: new Int32Array(NP), nfree: 0,
    // atoms owed to each source, in thousandths
    accT: 0, accF: 0, accN: 0, accS: 0,
    // the impacts: up to four puffs at once
    imx: new Int32Array(4), imy: new Int32Array(4), imz: new Int32Array(4), imn: new Int32Array(4),
    nextI: 0, inn: 0,
    // the solar wind's gusts
    cmeT: 0, cmeOn: 0, cmeK: 0, nextC: 0, cn: 0, cme: 0,
    // per frame
    sa: 0, ca: 0, al: 0, cx4: 512, cy4: 1504, vp4: 40, spin: 0, wind: 256, imf: 0, pdyn: 256,
    // the atoms step in three parts, one part a frame, each by the time since its last step; each part
    // leaves its glow on its own grid
    par: 0, hms: new Int32Array(3),
    gs: [new Int32Array(GW * GH), new Int32Array(GW * GH), new Int32Array(GW * GH)],
    // the glow they leave
    ge: new Int32Array(GW * GH),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 20000 + (rnd() & 16383);
  // the free slots come off the stack a part at a time in turn, so the three parts fill alike
  for (let k = 0; k < NP; k++) st.free[NP - 1 - k] = (k % 3) * PART + Math.floor(k / 3);
  st.nfree = NP;
  st.built = true;
}

// a smooth wander between hashed values every p ms, 0..255
function wander(st, t, p, id) {
  const g = Math.floor(t / p);
  const f = Math.floor(((t - g * p) * 256) / p);
  const s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const a = hash(g, id, st.seed) & 255;
  const b = hash(g + 1, id, st.seed) & 255;
  return a + (((b - a) * s) >> 8);
}

function spawn(st, x, y, z, vx, vy, vz) {
  if (st.nfree <= 0) return;
  const i = st.free[--st.nfree];
  st.px[i] = x;
  st.py[i] = y;
  st.pz[i] = z;
  st.vx[i] = vx;
  st.vy[i] = vy;
  st.vz[i] = vz;
  st.life[i] = 1 + Math.floor((7000 * EXPL[rnd() & 63]) / 256);
}

// an atom off the surface along the unit normal (nx, ny, nz) (Q12), at a speed (Q24), its direction spread
// by up to spread / 16 of the normal
function launch(st, nx, ny, nz, sp, spread) {
  const ex = (rnd() & 511) - 256;
  const ey = (rnd() & 511) - 256;
  const ez = (rnd() & 511) - 256;
  const dx = nx + ex * spread;
  const dy = ny + ey * spread;
  const dz = nz + ez * spread;
  const s = sp >> 12;
  spawn(st, (nx * R12) >> 12, (ny * R12) >> 12, (nz * R12) >> 12, dx * s, dy * s, dz * s);
}

// a point of the day side, more of them where the Sun is high: a uniform draw on the disc facing the Sun
function dayPoint(out) {
  let a;
  let b;
  let q;
  do {
    a = (rnd() & 8191) - 4096;
    b = (rnd() & 8191) - 4096;
    q = a * a + b * b;
  } while (q >= 16777216);
  out[0] = a;
  out[1] = -SQ1[q >> 14];
  out[2] = b;
}
const DP = new Int32Array(3);

function emit(st, ms) {
  const wind = st.wind;
  const cme = st.cme;
  // the slow thermal and photon-driven atoms over the day side: short hops that hug the ground
  st.accT += 380 * ms;
  while (st.accT >= 1000) {
    st.accT -= 1000;
    dayPoint(DP);
    launch(st, DP[0], DP[1], DP[2], (VESC * (30 + (rnd() % 86))) >> 8, 5);
  }
  // the faster atoms near the terminator, all the way round, which sunlight lifts off the ground and
  // sweeps over to the night side
  st.accF += (((((300 + ((wind * 300) >> 8)) * (256 + cme * 2)) >> 8) * st.pdyn) >> 8) * ms;
  while (st.accF >= 1000) {
    st.accF -= 1000;
    const ps = (rnd() & 262143) >>> 0; // round the terminator
    const ty = -(1300 + (rnd() & 1023)); // a little way into the day side, Q12
    const tr = SQ1[(ty * ty) >> 14];
    launch(st, (tr * cosA(ps)) >> 14, ty, (tr * sinA(ps)) >> 14, (VESC * (70 + (rnd() % 130))) >> 8, 12);
  }
  // the two cusps, where the field lets the wind in: a band of latitude on the day side
  const lat = 45147 - ((st.k3s > 0 ? st.k3s : 0) * 11651 >> 12) - ((cme * 10194) >> 8); // 62 degrees, to 46
  for (let h = 0; h < 2; h++) {
    const fl = wander(st, st.tms, 5300 + h * 1700, 40 + h);
    let rate = (((200 * wind) >> 8) * (90 + fl)) >> 8;
    rate = (((rate * (256 + cme * 2)) >> 8) * st.pdyn) >> 8;
    rate = (rate * (h === 0 ? 16384 + st.imf : 16384 - st.imf)) >> 14;
    let acc = (h === 0 ? st.accN : st.accS) + rate * ms;
    while (acc >= 1000) {
      acc -= 1000;
      const la = lat + ((rnd() & 1023) - 512) * 13; // +-9 degrees
      const lo = ((rnd() & 1023) - 512) * 78; // about +-55 degrees from noon
      const sl = sinA(la);
      const cl = cosA(la);
      const nx = h === 0 ? sl >> 2 : -(sl >> 2);
      const ny = -((cl * cosA(lo)) >> 16);
      const nz = (cl * sinA(lo)) >> 16;
      launch(st, nx, ny, nz, (VESC * (77 + (rnd() % 115))) >> 8, 5);
    }
    if (h === 0) st.accN = acc;
    else st.accS = acc;
  }
  // the impacts: each throws 40 to 100 atoms, 100 in 250 ms, from where it struck
  for (let m = 0; m < 4; m++) {
    let n = st.imn[m];
    if (n <= 0) continue;
    let k = (ms * 100 + 249) / 250 | 0;
    if (k > n) k = n;
    n -= k;
    st.imn[m] = n;
    for (let q = 0; q < k; q++) launch(st, st.imx[m], st.imy[m], st.imz[m], (VESC * (90 + (rnd() % 150))) >> 8, 9);
  }
}

function strike(st) {
  for (let m = 0; m < 4; m++) {
    if (st.imn[m] > 0) continue;
    // round the apex, the point of the dawn terminator heading along the orbit, which sweeps up the dust
    let a;
    let b;
    let c;
    let q;
    do {
      a = (rnd() & 8191) - 4096;
      b = (rnd() & 8191) - 4096;
      c = (rnd() & 8191) - 4096;
      q = a * a + b * b + c * c;
    } while (q >= 16777216 || q < 1048576);
    c = (c < 0 ? -c : c) + 3072;
    const r = isqrt(a * a + b * b + c * c);
    st.imx[m] = Math.floor((a * 4096) / r);
    st.imy[m] = Math.floor((b * 4096) / r);
    st.imz[m] = Math.floor((c * 4096) / r);
    st.imn[m] = 40 + ((st.k4s * 60) >> 12); // the more there are, the larger they come
    return;
  }
}

function step(st, part, ms) {
  const brad = 242; // the full push of sunlight, 2.4 times the surface gravity
  const vp4 = st.vp4;
  const sa = st.sa;
  const ca = st.ca;
  const cx4 = st.cx4;
  const cy4 = st.cy4;
  const px = st.px;
  const py = st.py;
  const pz = st.pz;
  const vx = st.vx;
  const vy = st.vy;
  const vz = st.vz;
  const life = st.life;
  const gs = st.gs[part];
  gs.fill(0);
  const end = (part + 1) * PART;
  for (let i = part * PART; i < end; i++) {
    let lf = life[i];
    if (lf <= 0) continue;
    lf -= ms;
    let x = px[i];
    let y = py[i];
    let z = pz[i];
    let x4 = x >> 8;
    let y4 = y >> 8;
    let z4 = z >> 8;
    if (lf <= 0) {
      life[i] = 0;
      st.free[st.nfree++] = i;
      continue;
    }
    const r2 = x4 * x4 + y4 * y4 + z4 * z4;
    let gi = r2 < 262144 ? r2 >> 8 : 1024 + ((r2 - 262144) >> 13);
    if (gi > 3199) gi = 3199;
    const g = GF[gi];
    let ux = vx[i];
    let uy = vy[i];
    let uz = vz[i];
    let fi = vp4 + ((uy * 137) >> 21) + 128;
    fi = fi < 0 ? 0 : fi > 255 ? 255 : fi;
    const f = FR[fi];
    ux -= ((x4 * g) >> 16) * ms;
    uy += (((brad * f) >> 8) - ((y4 * g) >> 16)) * ms;
    uz -= ((z4 * g) >> 16) * ms;
    x += (ux * ms) >> 12;
    y += (uy * ms) >> 12;
    z += (uz * ms) >> 12;
    vx[i] = ux;
    vy[i] = uy;
    vz[i] = uz;
    px[i] = x;
    py[i] = y;
    pz[i] = z;
    life[i] = lf;
    x4 = x >> 8;
    y4 = y >> 8;
    z4 = z >> 8;
    const xx = x4 * x4;
    if (xx + y4 * y4 + z4 * z4 < RR8) {
      // back on the ground
      life[i] = 0;
      st.free[st.nfree++] = i;
      continue;
    }
    // to the frame: x across, u up the panel, d toward the camera
    const u4 = (y4 * sa + z4 * ca) >> 14;
    const d4 = (z4 * sa - y4 * ca) >> 14;
    const sx = cx4 + x4;
    const sy = cy4 - u4;
    if (sy < -160 || sx < -128 || sx > 1152 || y4 > 4160 || y4 < -640 || z4 > 4096 || z4 < -4096) {
      life[i] = 0;
      st.free[st.nfree++] = i;
      continue;
    }
    // behind the planet, or in its shadow with no sunlight to scatter: the signs, not branches
    if (((d4 >> 31) & ((xx + u4 * u4 - RR8) >> 31)) | ((-y4 >> 31) & ((xx + z4 * z4 - RR8) >> 31))) continue;
    const hx = (sx - 16) >> 1;
    const hy = (sy - 16) >> 1;
    const ci = (hx >> 4) + 1;
    const cj = (hy >> 4) + 1;
    if (ci < 0 || ci > GW - 2 || cj < 0 || cj > GH - 2) continue;
    const fx = hx & 15;
    const fy = hy & 15;
    const k = cj * GW + ci;
    const a = (16 - fx) * f;
    const b = fx * f;
    gs[k] += a * (16 - fy);
    gs[k + 1] += b * (16 - fy);
    gs[k + GW] += a * fy;
    gs[k + GW + 1] += b * fy;
  }
}

function advance(st, ms, both) {
  const t = st.tms;
  // the solar wind's gusts: a front reaches the cusps, holds and fades
  if (((t - st.nextC) | 0) >= 0) {
    st.cn++;
    const h = hash(st.cn, 61, st.seed);
    st.cmeOn = 1;
    st.cmeT = t;
    st.cmeK = 96 + ((h >>> 16) % 192); // each gust its own strength
    const span = 25000 + (h % 35000);
    const kp = st.k3s > 0 ? st.k3s : 0;
    const kn = st.k3s < 0 ? -st.k3s : 0;
    st.nextC = (t + span - (((span >> 4) * kp * 5) >> 11) + ((span * kn) >> 12)) >>> 0;
  }
  let env = 0;
  if (st.cmeOn) {
    const ga = (t - st.cmeT) | 0;
    if (ga >= 14000) st.cmeOn = 0;
    else if (ga < 2000) env = Math.floor((ga * 256) / 2000);
    else if (ga < 5000) env = 256;
    else {
      const s = Math.floor(((14000 - ga) * 256) / 9000);
      env = (s * s) >> 8;
    }
  }
  st.cme = (env * st.cmeK) >> 8;
  // the meteoroids
  if (((t - st.nextI) | 0) >= 0) {
    st.inn++;
    strike(st);
    const h = hash(st.inn, 71, st.seed);
    const k4 = st.k4s; // 0..4096
    const rate = 400 + ((k4 * 5600) >> 12); // strikes in a thousand seconds
    const mean = Math.floor(1000000 / rate);
    st.nextI = (t + 1 + Math.floor((mean * EXPL[h & 63]) / 256)) >>> 0;
  }
  emit(st, ms);
  for (let q = 0; q < 3; q++) {
    st.hms[q] += ms;
    if (both || st.par === q) {
      step(st, q, st.hms[q] > 150 ? 150 : st.hms[q]);
      st.hms[q] = 0;
    }
  }
  st.par = st.par === 2 ? 0 : st.par + 1;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < -1 ? -1 : kv[1] > 1 ? 1 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  let pre = 0;
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.nextI = (st.tms + 2500 + (hash(0, 72, st.seed) % 5000)) >>> 0;
    st.nextC = (st.tms + 30000 + (hash(0, 62, st.seed) % 40000)) >>> 0;
    pre = 160; // nine seconds of atoms before the first frame, so the tail stands at once
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  for (let p = 0; p <= pre; p++) {
    frameSetup(st, st.tms);
    advance(st, p < pre ? 56 : ms, p < pre);
    st.tms = (st.tms + (p < pre ? 56 : ms)) >>> 0;
  }
  // the glow follows the atoms over 150 ms, so a fast one leaves a short streak along the tail
  let aq = Math.floor((ms * 256) / 150);
  if (aq > 256 || pre > 0) aq = 256;
  const gs0 = st.gs[0];
  const gs1 = st.gs[1];
  const gs2 = st.gs[2];
  const ge = st.ge;
  for (let k = 0; k < GW * GH; k++) {
    let v = gs0[k] + gs1[k] + gs2[k];
    if (v > 6000000) v = 6000000;
    ge[k] += ((v - ge[k]) * aq) >> 8;
  }
}

function frameSetup(st, t) {
  // the camera round the planet: 110 degrees from the Sun at 0, 50 at -1, 165 at 1, and a slow sway of up
  // to 3 degrees that never comes back the same way
  const k1q = st.k1s;
  let al = 80100 + (k1q < 0 ? (k1q * 43691) >> 12 : (k1q * 40050) >> 12);
  al += ((wander(st, t, 37000, 81) - 128) * 2185) >> 7;
  st.sa = sinA(al);
  st.ca = cosA(al);
  st.al = al;
  // the frame: the planet low in the panel, rising toward the middle as the tail turns toward the camera,
  // and wandering an LED either way
  st.cx4 = 512 + (((wander(st, t, 29000, 82) - 128) * 16) >> 7);
  const lift = k1q > 0 ? (k1q * 416) >> 12 : 0;
  st.cy4 = 1504 - lift + (((wander(st, t, 43000, 83) - 128) * 16) >> 7);
  // Mercury's speed away from the Sun, in quarters of a km/s, wandering 2 km/s as it goes round
  st.vp4 = ((st.k2s * 40) >> 12) + (((wander(st, t, 31000, 84) - 128) * 8) >> 7);
  // which way the solar wind's field leans, north or south, which opens one cusp more than the other
  st.imf = (wander(st, t, 23000, 85) - 128) * 64;
  // and how hard it presses, never quite still: three quarters to five quarters
  st.pdyn = 192 + (wander(st, t, 11000, 86) >> 1);
  // the solar wind on the cusps
  const k3q = st.k3s;
  st.wind = k3q < 0 ? 256 + ((k3q * 244) >> 12) : 256 + ((k3q * 194) >> 12);
  // the ground turns once in 250 s
  st.spin = (Math.imul(17180, t) >>> 20) & 4095;
}

// a glow row spread across the 64 columns, one part in four and three in four; two rows are kept, the
// one either side of the LED row, and as the LED rows go down each is filled once
const GROW = [new Int32Array(W), new Int32Array(W)];
const GROWJ = [-1, -1];
function glowRow(ge, j) {
  const b = GROW[j & 1];
  if (GROWJ[j & 1] === j) return b;
  GROWJ[j & 1] = j;
  const o = j * GW;
  for (let x = 0; x < W; x++) {
    const m = x >> 1;
    b[x] = (x & 1) === 0 ? (ge[o + m] + ge[o + m + 1] * 3) >> 2 : (ge[o + m + 1] * 3 + ge[o + m + 2]) >> 2;
  }
  return b;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const sa = st.sa;
  const ca = st.ca;
  const cx4 = st.cx4;
  const cy4 = st.cy4;
  const ge = st.ge;
  // the ground's longitude at the camera's own angle 0: the Sun stands at 90 + alpha degrees in the frame
  const lon0 = (st.spin - 1024 - (st.al >> 6)) & 4095;
  GROWJ[0] = -1;
  GROWJ[1] = -1;
  for (let y = 0; y < H; y++) {
    // the glow rows either side of this LED row, one part in four and three in four
    const ry = y >> 1;
    const ja = (y & 1) === 0 ? ry : ry + 1;
    const jb = ja + 1;
    const wa = (y & 1) === 0 ? 1 : 3;
    const wb = 4 - wa;
    const rowA = glowRow(ge, ja);
    const rowB = glowRow(ge, jb);
    const dy = cy4 - (y * 16 + 8);
    const dy2 = dy * dy;
    if (dy2 >= 112896) {
      // a row clear of the planet: the glow alone
      for (let x = 0; x < W; x++) {
        const ti = (rowA[x] * wa + rowB[x] * wb) >> 16;
        const c = COL[ti > 1023 ? 1023 : ti];
        if (c !== 0) display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
      }
      continue;
    }
    for (let x = 0; x < W; x++) {
      const gv = rowA[x] * wa + rowB[x] * wb;
      let ti = gv >> 16;
      ti = ti > 1023 ? 1023 : ti;
      const c = COL[ti];
      let r = c & 255;
      let g = (c >> 8) & 255;
      let b = c >> 16;
      const dx = x * 16 + 8 - cx4;
      const r2 = dx * dx + dy2;
      if (r2 < 112896) {
        let cov = 256;
        if (r2 >= 92416) cov = COV[(r2 - 92416) >> 5];
        if (cov > 0) {
          const nz = ZT[r2 >= RR8 ? 1599 : r2 >> 6];
          const nx = (dx * 3277) >> 8;
          const ny = (dy * 3277) >> 8;
          const mu0 = (nz * ca - ny * sa) >> 14;
          let pr = 0;
          let pg = 0;
          let pb = 0;
          if (mu0 > -900) {
            const anx = nx < 0 ? -nx : nx;
            const ir = IRH[(anx > 4095 ? 4095 : anx) >> 4];
            const lon = (atan2q(nz, ny) + lon0) & 4095;
            let row = ((nx + 4096) * 64) >> 13;
            row = row < 0 ? 0 : row > 63 ? 63 : row;
            const cell = MAP[row * MW + (lon >> 5)];
            const alb = cell & 255;
            const tint = (cell >> 8) & 255;
            const sl = (cell << 8) >> 24;
            const sb = cell >> 24;
            const sel = (((nz * sa + ny * ca) >> 14) * ir) >> 12;
            const seb = -((((nx * mu0) >> 12) * ir) >> 12);
            const m0 = mu0 - ((sl * sel + sb * seb) >> 7);
            if (m0 > 0) {
              const den = (m0 + nz) >> 4;
              let ls = den > 0 ? ((m0 >> 4) * RCP[den > 1023 ? 1023 : den]) >> 12 : 0; // Q8, mu0 / (mu0 + mu)
              ls = ls > 256 ? 256 : ls;
              const v = (alb * ls) >> 7; // up to twice the albedo where the limb is lit
              pr = (v * (250 - ((tint - 128) >> 1))) >> 8;
              pg = (v * 238) >> 8;
              pb = (v * (210 + tint - 128)) >> 8;
              if (pr > 230) pr = 230;
              if (pg > 230) pg = 230;
              if (pb > 230) pb = 230;
            }
          }
          // the globe hides what is behind it; the glow in front was kept, the glow behind it was not drawn
          const keep = 256 - cov;
          r = ((r * keep) >> 8) + ((pr * cov) >> 8) + ((r * cov * 3) >> 10);
          g = ((g * keep) >> 8) + ((pg * cov) >> 8) + ((g * cov * 3) >> 10);
          b = ((b * keep) >> 8) + ((pb * cov) >> 8) + ((b * cov * 3) >> 10);
        }
      }
      if (r > 0 || g > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
