// ===== Patternflow pattern =====
// Title:   Polar Crown
// Family:  vortexcrystal
// Idea:    The north pole of an invented cold giant seen from a probe high over it while the Sun stands a few degrees above the polar horizon, where a ring of five to nine spiral cyclones locks round one cyclone on the pole like a crystal, each storm's arms and eyewall throwing long shadows away from the low Sun, the ring turning with the planet and slowly drifting, and now and then a storm from lower latitudes pushes its way into the ring until another is squeezed out and fades, while lightning flickers in the towers of the storms that sit in night.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the clusters of cyclones Juno found round Jupiter's poles in 2017, eight round one in the north and five round one in the south, and the sixth cyclone that joined the southern ring in late 2019 (from memory, not checked); the planet, its colours and its tilt are invented; each cyclone moves as a shielded point vortex, carried round the others by their swirl, drawn poleward by the beta drift and held off by the shields, integrated in fixed point; each is drawn as a logarithmic spiral with an eyewall, its height field lit by the low Sun with a shadow swept along the Sun's azimuth; original, pattern round 422
// Round:   422
// ===============================
// @matrix 64x128
// @knobs Cyclones=5..9, Sun=0..4, View=-1..1, Swirl=-1..1
//
// Knob 1: Cyclones. How many storms ring the polar one. At 5 it is a pentagon of big storms; each step adds one, and the ring widens and its storms shrink, until at 9 a tight crown of nine circles the pole. Turning it sends a new storm in from the edge, or squeezes one out.
// Knob 2: Sun. How high the Sun stands over the pole. At 0 it is six degrees below, the pole is in night, only the storms on the Sun's side catch it at a graze and the rest show by their lightning; at 2 it is twelve degrees up, the storm farthest from it sits in night and every arm throws a long shadow; at 4 it is thirty degrees up, the whole cap is lit and the shadows are short.
// Knob 3: View. How high over the planet the probe looks down from. At -1 it is thirty-two degrees up, the crown is a flattened band near the top limb and the zones and belts fill the panel; at 0 it is sixty-eight; at 1 it is straight over the pole and the crown is a round target.
// Knob 4: Swirl. How hard the storms spin. At -1 they are loose flocculent whirls with soft arms and a crowd of small eddies between them; at 0 they are spirals; at 1 their arms wind tight, their eyes clear, their eyewalls stand tall enough to throw shadows across the next storm and the lightning comes more often.

const W = 64;
const H = 128;
const CX8 = 256; // the planet's centre, in eighths of an LED
const CY8 = 576;
const SXM = 9709; // eighths of an LED to Q12 of the radius (54 LEDs), times 1024
const MAPC = 88; // one map cell, Q12 of the radius: about 1.16 LED
const MAPR = 32 * MAPC; // half the map's side
const IN2 = 6039798; // the map alone inside 0.600 of the radius (squared, Q24)
const OUT2 = 7644119; // the zones and belts alone outside 0.675
const NC = 14; // storm slots
const NE = 18; // eddy slots
const NT = 8; // tower slots
const NF = 4; // lightning slots
const QMAX = 466; // a storm reaches 1.35 of its radius: (1.35)^2 x 256
const STEP = 20; // ms in one step of the storms' motion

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

// whether the clock t has reached x, across the wrap
const due = (t, x) => ((t - x) | 0) >= 0;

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

// the angle of a ratio q/256, in steps of a 1024 turn, from 0 to 128, found by walking the sine table
const ATN = new Int32Array(257);
(function () {
  let j = 0;
  for (let q = 0; q <= 256; q++) {
    while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
    let k = j;
    if (j < 128) {
      const e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
      const e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q24, so that a ratio is one multiply
const RCP = new Int32Array(520);
for (let i = 1; i < 520; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (u, v) in steps of a 1024 turn; |u| and |v| under 520
function atan2q(v, u) {
  const ax = u < 0 ? -u : u;
  const ay = v < 0 ? -v : v;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

// the depth of the sphere, Q12, by 1 - r^2 in steps of 1/4096
const SQ = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) SQ[i] = isqrt(i * 4096);

// the latitude of a height z, in 1/4096 of a turn, by z/8 + 512
const ASN = new Int32Array(1025);
(function () {
  for (let k = 0; k <= 1024; k++) {
    const z = (k - 512) * 32; // Q14
    const az = z < 0 ? -z : z;
    let lo = 0;
    let hi = 65536;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (sinA(m) <= az) lo = m;
      else hi = m;
    }
    ASN[k] = z < 0 ? -(lo >> 6) : lo >> 6;
  }
})();

// a raised cosine over 64 steps, 256 at the ends of the bell's middle
const BUMP = new Int32Array(65);
for (let i = 0; i <= 64; i++) BUMP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;
function bell(x, c, w) {
  // 256 at c, falling to 0 at c +- w, all in the same units
  const d = x < c ? c - x : x - c;
  if (d >= w) return 0;
  return BUMP[Math.floor((d * 64) / w)];
}

// half the log of q/256, in 1024ths of a turn per radian, by q, the squared radius over the storm's in Q8
const LG = new Int32Array(QMAX + 1);
(function () {
  const K2 = 10680666; // 81.487 in Q16, doubled
  const acc = new Array(QMAX + 1).fill(0);
  for (let q = 257; q <= QMAX; q++) acc[q] = acc[q - 1] + Math.floor(K2 / (2 * q - 1));
  for (let q = 255; q >= 1; q--) acc[q] = acc[q + 1] - Math.floor(K2 / (2 * q + 1));
  acc[0] = acc[1];
  for (let q = 0; q <= QMAX; q++) LG[q] = acc[q] >> 16;
})();

// a storm's profile by q: the arms' envelope, the eyewall, the moat of the shield, and how much the storm owns the cell
const ENV = new Int32Array(QMAX + 1);
const EYE = new Int32Array(QMAX + 1);
const EYD = new Int32Array(QMAX + 1);
const OWN = new Int32Array(QMAX + 1);
(function () {
  for (let q = 0; q <= QMAX; q++) {
    const r = isqrt(q * 256); // Q8 of the storm's radius
    let e = 0;
    if (r > 30) {
      if (r < 100) e = 256 - bell(r, 100, 70);
      else if (r < 170) e = 256;
      else e = bell(r, 170, 100);
    }
    ENV[q] = e;
    // a raised core, and the dark moat of the shield just outside the arms
    EYE[q] = bell(r, 0, 96) - ((bell(r, 295, 60) * 90) >> 8);
    // the eye, opened by the Swirl knob
    EYD[q] = bell(r, 0, 34);
    OWN[q] = r < 240 ? 256 : r >= 330 ? 0 : Math.floor(((330 - r) * 256) / 90);
  }
})();

// the cloud band across a spiral arm: narrow bright arms over wide dark lanes, mean near 0
const SPW = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const c = (16384 + SIN[(i + 256) & 1023]) >> 7;
  SPW[i] = ((((c * c) >> 8) * 3) >> 1) - 128;
}

// a tower's dome by q, the squared distance over its radius in Q8
const TOW = new Int32Array(257);
for (let q = 0; q <= 256; q++) TOW[q] = ((256 - q) * (256 - q)) >> 8;

// a lightning flash over its life in 32 steps: a stroke, a dark gap, a second stroke, the afterglow
const FLP = [255, 255, 200, 90, 40, 30, 60, 220, 240, 180, 120, 80, 60, 45, 35, 28, 22, 17, 13, 10, 8, 6, 5, 4, 3, 2, 2, 1, 1, 0, 0, 0, 0];

// exp(-k/64) in Q16
const EX = new Int32Array(512);
EX[0] = 65536;
for (let k = 1; k < 512; k++) EX[k] = EX[k - 1] - ((EX[k - 1] * 1016) >> 16); // exp(-k/64), Q16

// the light a cloud gives back by L, the Sun's height on its slope (Q12, from -256 by 16)
const LT = new Int32Array(290);
for (let i = 0; i < 290; i++) {
  const L = i * 16 - 256;
  if (L <= -256) LT[i] = 0;
  else if (L < 0) LT[i] = ((L + 256) * 8) >> 8;
  else {
    let k = (L * 275) >> 12;
    if (k > 511) k = 511;
    LT[i] = 8 + ((247 * (65536 - EX[k])) >> 16);
  }
}
function lit(L) {
  let i = (L + 256) >> 4;
  if (i < 0) i = 0;
  else if (i > 289) i = 289;
  return LT[i];
}

// the colour of sunlight by its height over the cloud (sp >> 6): red and dim at a graze
const LCR = new Int32Array(65);
const LCG = new Int32Array(65);
const LCB = new Int32Array(65);
(function () {
  const K = [0, 255, 168, 120, 4, 255, 200, 150, 10, 255, 226, 190, 22, 255, 242, 222, 64, 255, 248, 236];
  for (let i = 0; i <= 64; i++) {
    let k = 0;
    while (k + 2 < K.length / 4 && i >= K[4 * (k + 1)]) k++;
    const x0 = K[4 * k];
    const x1 = K[4 * k + 4];
    let f = Math.floor(((i - x0) * 256) / (x1 - x0));
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    LCR[i] = K[4 * k + 1] + (((K[4 * k + 5] - K[4 * k + 1]) * f) >> 8);
    LCG[i] = K[4 * k + 2] + (((K[4 * k + 6] - K[4 * k + 2]) * f) >> 8);
    LCB[i] = K[4 * k + 3] + (((K[4 * k + 7] - K[4 * k + 3]) * f) >> 8);
  }
})();

// three cloud palettes by height, 64 steps each: the polar haze between the storms, cream storms, blue-white storms
const PALK = [
  [0, 6, 9, 18, 16, 18, 25, 42, 30, 54, 62, 78, 44, 130, 128, 124, 63, 220, 216, 206],
  [0, 20, 14, 20, 14, 60, 46, 44, 28, 150, 124, 98, 40, 226, 198, 156, 63, 255, 244, 220],
  [0, 10, 16, 36, 14, 30, 50, 84, 28, 96, 126, 162, 40, 186, 210, 228, 63, 245, 250, 255],
];
const PAL = new Int32Array(3 * 64 * 3);
(function () {
  for (let p = 0; p < 3; p++) {
    const K = PALK[p];
    for (let i = 0; i < 64; i++) {
      let k = 0;
      while (k + 2 < K.length / 4 && i >= K[4 * (k + 1)]) k++;
      const x0 = K[4 * k];
      const x1 = K[4 * k + 4];
      let f = Math.floor(((i - x0) * 256) / (x1 - x0));
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      for (let c = 0; c < 3; c++) PAL[(p * 64 + i) * 3 + c] = K[4 * k + 1 + c] + (((K[4 * k + 5 + c] - K[4 * k + 1 + c]) * f) >> 8);
    }
  }
})();

// the zones and belts by latitude (1/4096 turn, from -1024 by 4): colour, and how far each wanders
const BLAT = [
  -1024, 50, 60, 80, -600, 50, 60, 80, -470, 92, 90, 90, -330, 72, 62, 60, -170, 116, 110, 100, -60, 84, 70, 60, 60, 120, 114, 104,
  180, 82, 68, 58, 320, 104, 100, 96, 450, 64, 68, 78, 560, 50, 60, 80, 1024, 50, 60, 80,
];
const BR = new Int32Array(513);
const BG = new Int32Array(513);
const BB = new Int32Array(513);
const BWV = new Int32Array(513);
(function () {
  const n = BLAT.length / 4;
  for (let i = 0; i <= 512; i++) {
    const la = i * 4 - 1024;
    let k = 0;
    while (k + 2 < n && la >= BLAT[4 * (k + 1)]) k++;
    const x0 = BLAT[4 * k];
    const x1 = BLAT[4 * k + 4];
    let f = Math.floor(((la - x0) * 256) / (x1 - x0));
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    // a smoothstep so each band has a flat middle and a soft edge
    f = (((f * f) >> 8) * (768 - 2 * f)) >> 9;
    BR[i] = BLAT[4 * k + 1] + (((BLAT[4 * k + 5] - BLAT[4 * k + 1]) * f) >> 8);
    BG[i] = BLAT[4 * k + 2] + (((BLAT[4 * k + 6] - BLAT[4 * k + 2]) * f) >> 8);
    BB[i] = BLAT[4 * k + 3] + (((BLAT[4 * k + 7] - BLAT[4 * k + 3]) * f) >> 8);
    const a = la < 0 ? -la : la;
    BWV[i] = a > 560 ? 0 : a > 460 ? ((560 - a) * 7) / 100 : 7;
    BWV[i] = BWV[i] | 0;
  }
})();
// the zonal wind by latitude, in 1/4096 turn per 64 s against the pole: jets on the band edges
const BWD = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const la = i * 4 - 1024;
  BWD[i] = ((SIN[(la * 3) & 1023] * 52) >> 14) + ((SIN[(la * 5 + 100) & 1023] * 22) >> 14);
}

// limb darkening and the haze over the limb, by depth (sz >> 6)
const LD = new Int32Array(65);
const HZ = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  LD[i] = 96 + ((160 * isqrt(i << 10)) >> 8);
  HZ[i] = i < 12 ? ((12 - i) * (12 - i) * 150) / 144 : 0;
  HZ[i] = HZ[i] | 0;
}
// the glow just past the limb, by (r^2 - 1) in Q24 >> 14
const GLW = new Int32Array(160);
for (let k = 0; k < 160; k++) GLW[k] = (EX[k * 3 > 511 ? 511 : k * 3] * 150) >> 16;

// the steepness of the Sun's light by its height sp (Q12 >> 3): cells of fall per cell, Q8
const TANT = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const s = i * 8; // Q12
  const c = isqrt(16777216 - s * s); // Q12
  let t = c > 0 ? Math.floor((s * 256) / c) : 65535;
  if (t < 10) t = 10;
  TANT[i] = t;
}

// the depth of the cap at each map cell, Q12
const WT = new Int32Array(4096);
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) {
    const u = (2 * i + 1) * 44 - MAPR;
    const v = (2 * j + 1) * 44 - MAPR;
    const t = 16777216 - u * u - v * v;
    WT[j * 64 + i] = t > 0 ? isqrt(t) : 0;
  }

// the cells of each map row that an LED can read: the cap and one cell round it
const ROWA = new Int32Array(64);
const ROWB = new Int32Array(64);
for (let j = 0; j < 64; j++) {
  const dj = 2 * j + 1 - 64;
  let a = 64;
  let b = -1;
  for (let i = 0; i < 64; i++) {
    const di = 2 * i + 1 - 64;
    if (di * di + dj * dj <= 4356) {
      if (i < a) a = i;
      b = i;
    }
  }
  ROWA[j] = a;
  ROWB[j] = b;
}

// the storms' pull on each other by the squared distance (Q10 of the radius): the shields push, the swirl carries
const REP = new Int32Array(4097);
const SWT = new Int32Array(4097);
(function () {
  // exp(-d^2 / (2 x 0.19^2)): d^2 = q/1024, so the exponent is q/74 in the 1/64 steps of EX: q x 64 / 74
  for (let q = 0; q <= 4096; q++) {
    const k = Math.floor((q * 64) / 74);
    REP[q] = k > 511 ? 0 : (EX[k] * 6623) >> 16; // 0.06 / 0.19 per s, per 20 ms step, Q20
    // (1 - exp(-d^2/0.01)) exp(-d^2/0.5) / d^2, the shielded swirl
    const ka = (q * 25) >> 2;
    const kb = q >> 3;
    const near = (ka > 511 ? 65536 : 65536 - EX[ka]) >> 4;
    const far = (kb > 511 ? 0 : EX[kb]) >> 4;
    const p = (near * far) >> 12;
    SWT[q] = q < 1 ? 1258 : Math.floor((p * 12882) / (q * 4096));
  }
})();

// the storms' ring radius by how many there are, Q16 of the planet's radius
const RING = [27330, 28574, 29753, 30802, 31653];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    acc: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    nT: 5,
    th: 0, w1: 0, w2: 0, w3: 0, w4: 0, w5: 0,
    // storms
    cs: new Int32Array(NC), // 0 none, 1 settled, 2 coming in, 3 leaving
    cc: new Int32Array(NC), // 1 for the polar storm
    px: new Int32Array(NC), py: new Int32Array(NC), // Q16
    g: new Int32Array(NC), gT: new Int32Array(NC), gN: new Int32Array(NC), // Q12
    ca: new Int32Array(NC), // radius, Q12
    arm: new Int32Array(NC), pit: new Int32Array(NC), pal: new Int32Array(NC),
    psi: new Int32Array(NC), om: new Int32Array(NC), psf: new Int32Array(NC), omf: new Int32Array(NC),
    fd: new Int32Array(NC), // fade, Q12
    tsn: new Int32Array(NC), // time in this state, ms
    // eddies
    es: new Int32Array(NE), ex: new Int32Array(NE), ey: new Int32Array(NE), ea: new Int32Array(NE),
    ep: new Int32Array(NE), eo: new Int32Array(NE), et: new Int32Array(NE), el: new Int32Array(NE),
    // towers
    ts: new Int32Array(NT), tc: new Int32Array(NT), tr0: new Int32Array(NT), ta0: new Int32Array(NT),
    th0: new Int32Array(NT), trd: new Int32Array(NT), tt: new Int32Array(NT), tl: new Int32Array(NT),
    nextTw: 0, nextEd: 0, nextNew: 0, hold: 0, nextNewKnob: 0,
    // lightning: which tower, when, how long
    fsOn: new Int32Array(NF), fsK: new Int32Array(NF), fsT: new Int32Array(NF), fsL: new Int32Array(NF), nextFl: 0,
    tcu: 0, tcv: 0,
    // per frame
    sL: 0, cL: 0, ce: 0, se: 0, ca0: 0, sa0: 0, s0: 0, s1: 0, s2: 0, rotC: 16384, rotS: 0, rot1024: 0, swirl: 0,
    MH: new Int32Array(4096), MI: new Uint8Array(4096), MW: new Int32Array(4096),
    MRG: new Uint32Array(4096), MB: new Uint8Array(4096), // the lit map: red and green in one word, blue
    BD: new Int32Array(513),
    lvc: 0, azv: 0,
    // the panel's geometry, LED by LED: map cell, its weights, how much of the map, depth, and the latitude and longitude of the zones
    GC: new Int16Array(W * H), GF: new Uint16Array(W * H), GW: new Uint16Array(W * H), GM: new Uint8Array(W * H),
    GU: new Int16Array(W * H), GZ: new Int16Array(W * H), GB: new Int16Array(W * H), GL: new Int16Array(W * H),
    gOk: false, gLv: 0, gAz: 0, gRow: 0,
    fc: 0, mapOk: false,
    // a zone colour worked out on an even row, kept for the row below
    PBR: new Int32Array(32), PBG: new Int32Array(32), PBB: new Int32Array(32), PBY: new Int32Array(32),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 40000 + (rnd() & 16383);
  st.th = (rnd() & 262143) * 1024;
  st.w1 = (rnd() & 262143) * 1024;
  st.w2 = (rnd() & 262143) * 1024;
  st.w3 = (rnd() & 262143) * 1024;
  st.w4 = (rnd() & 262143) * 1024;
  st.w5 = (rnd() & 262143) * 1024;
  st.built = true;
}

function ringSize(n, polar) {
  // a storm's radius by how many ring the pole, Q12
  return polar ? 717 - 25 * (n - 5) : 716 - 54 * (n - 5);
}

function dress(st, i, polar) {
  // the look of a new storm: arms, pitch, palette, spin
  const h = rnd();
  st.arm[i] = 2 + (h % 2);
  st.pit[i] = 72 + ((h >>> 4) % 32); // cot of the pitch angle, Q4: the arms wind 1.5 to 2 turns
  st.pal[i] = polar ? 2 : 1 + ((h >>> 9) % 2);
  st.psi[i] = (h >>> 12) & 1023;
  st.psf[i] = (h >>> 22) & 1023;
  st.om[i] = 60 + ((h >>> 3) % 50); // 1/1048576 of a turn per ms: a turn in 9.5 to 17.5 s
  st.omf[i] = 25 + ((h >>> 15) % 30);
  const g = 3600 + (rnd() % 1100);
  st.g[i] = g;
  st.gT[i] = g;
  st.gN[i] = 0;
}

// the size a storm settles to: by how many ring the pole, its strength, whether it is still coming in, and the swirl
function sizeOf(st, i, n, sw) {
  const a = (ringSize(n, st.cc[i] === 1) * (3200 + ((st.g[i] * 225) >> 10))) >> 12;
  return (((a * (st.cs[i] === 2 ? 220 : 256)) >> 8) * (256 - ((sw * 72) >> 12))) >> 8;
}

function freeSlot(st) {
  for (let i = 0; i < NC; i++) if (st.cs[i] === 0) return i;
  return -1;
}

function spawnStorm(st, t) {
  const i = freeSlot(st);
  if (i < 0) return;
  dress(st, i, false);
  const an = (rnd() & 1023) * 256;
  st.px[i] = (cosA(an) * 44000) >> 14;
  st.py[i] = (sinA(an) * 44000) >> 14;
  st.cs[i] = 2;
  st.cc[i] = 0;
  st.fd[i] = 0;
  st.tsn[i] = 0;
  st.ca[i] = ringSize(st.nT, false) >> 1;
  st.g[i] = 3000 + (rnd() % 900);
  st.gT[i] = st.g[i];
  st.gN[i] = t + 12000;
}

function init(st, t, n) {
  for (let i = 0; i < NC; i++) st.cs[i] = 0;
  // the polar storm, a little off the pole
  dress(st, 0, true);
  st.cs[0] = 1;
  st.cc[0] = 1;
  st.px[0] = ((rnd() & 2047) - 1024) * 2;
  st.py[0] = ((rnd() & 2047) - 1024) * 2;
  st.fd[0] = 4096;
  st.g[0] = 4600 + (rnd() % 600);
  st.gT[0] = st.g[0];
  st.ca[0] = sizeOf(st, 0, n, st.k4s);
  const r0 = RING[n - 5];
  const a0 = (rnd() & 1023) * 256;
  for (let k = 0; k < n; k++) {
    const i = k + 1;
    dress(st, i, false);
    const an = a0 + Math.floor((k * 262144) / n) + ((rnd() & 4095) - 2048) * 2;
    st.px[i] = (cosA(an) * r0) >> 14;
    st.py[i] = (sinA(an) * r0) >> 14;
    st.cs[i] = 1;
    st.cc[i] = 0;
    st.fd[i] = 4096;
    st.ca[i] = sizeOf(st, i, n, st.k4s);
    st.gN[i] = t + 2000 + (rnd() % 14000);
  }
  st.gN[0] = t + 5000;
  for (let e = 0; e < NE; e++) st.es[e] = 0;
  for (let k = 0; k < NT; k++) st.ts[k] = 0;
  // a few eddies and towers already alive
  for (let e = 0; e < 8; e++) spawnEddy(st, t - (rnd() % 9000));
  for (let k = 0; k < 4; k++) spawnTower(st, t - (rnd() % 4000));
  st.nextTw = t + 900;
  st.nextEd = t + 700;
  st.nextNew = t + 30000 + (rnd() % 15000);
  st.hold = 0;
  for (let f = 0; f < NF; f++) st.fsOn[f] = 0;
  st.nextFl = t + 1500;
}

function spawnEddy(st, t) {
  let e = -1;
  for (let k = 0; k < NE; k++)
    if (st.es[k] === 0) {
      e = k;
      break;
    }
  if (e < 0) return;
  for (let tries = 0; tries < 4; tries++) {
    const an = (rnd() & 1023) * 256;
    const r = 8000 + (rnd() % 34000);
    const x = (cosA(an) * r) >> 14;
    const y = (sinA(an) * r) >> 14;
    let ok = true;
    for (let i = 0; i < NC && ok; i++) {
      if (st.cs[i] === 0) continue;
      const dx = (x - st.px[i]) >> 4;
      const dy = (y - st.py[i]) >> 4;
      const lim = (st.ca[i] * 270) >> 8;
      if (dx * dx + dy * dy < lim * lim) ok = false;
    }
    if (!ok) continue;
    st.es[e] = 1;
    st.ex[e] = x;
    st.ey[e] = y;
    st.ea[e] = 120 + (rnd() % 110);
    st.ep[e] = rnd() & 1023;
    st.eo[e] = 140 + (rnd() % 120);
    st.et[e] = t | 0;
    st.el[e] = 9000 + (rnd() % 14000);
    return;
  }
}

function spawnTower(st, t) {
  let k = -1;
  for (let j = 0; j < NT; j++)
    if (st.ts[j] === 0) {
      k = j;
      break;
    }
  if (k < 0) return;
  let i = rnd() % NC;
  let n = 0;
  while (st.cs[i] !== 1 && n < NC) {
    i = (i + 1) % NC;
    n++;
  }
  if (st.cs[i] !== 1) return;
  st.ts[k] = 1;
  st.tc[k] = i;
  st.tr0[k] = 40 + (rnd() % 170); // Q8 of the storm's radius
  st.ta0[k] = rnd() & 1023;
  st.th0[k] = 300 + (rnd() % 360); // Q8 cells
  st.trd[k] = 16 + (rnd() % 12); // Q4 cells
  st.tt[k] = t | 0;
  st.tl[k] = 3500 + (rnd() % 4500);
}

// the storms' motion over one 20 ms step
function step(st, sw) {
  const swk = 256 + ((sw * 128) >> 12); // the swirl knob on the carry, Q8
  for (let i = 0; i < NC; i++) {
    if (st.cs[i] === 0) continue;
    let vx = -((st.px[i] * 66) >> 16);
    let vy = -((st.py[i] * 66) >> 16);
    for (let j = 0; j < NC; j++) {
      if (j === i || st.cs[j] === 0) continue;
      const dx = (st.px[i] - st.px[j]) >> 4;
      const dy = (st.py[i] - st.py[j]) >> 4;
      let q = (dx * dx + dy * dy) >> 14;
      if (q > 4096) continue;
      const gj = (st.g[j] * st.fd[j]) >> 12;
      const e = (REP[q] * gj) >> 12;
      vx += (dx * e) >> 16;
      vy += (dy * e) >> 16;
      const s = (((SWT[q] * gj) >> 12) * swk) >> 8;
      vx -= (dy * s) >> 16;
      vy += (dx * s) >> 16;
    }
    if (st.cs[i] === 3) {
      // a storm squeezed out drifts away from the pole as it fades
      vx += (st.px[i] * 110) >> 16;
      vy += (st.py[i] * 110) >> 16;
    }
    st.px[i] += vx;
    st.py[i] += vy;
    if (st.cc[i] === 0) {
      const r2 = (st.px[i] >> 4) * (st.px[i] >> 4) + (st.py[i] >> 4) * (st.py[i] >> 4);
      if (r2 > 12960000) st.cs[i] = 0; // past 0.88 of the radius
    }
  }
  // the eddies ride the storms' swirl
  for (let e = 0; e < NE; e++) {
    if (st.es[e] === 0) continue;
    let vx = 0;
    let vy = 0;
    for (let j = 0; j < NC; j++) {
      if (st.cs[j] === 0) continue;
      const dx = (st.ex[e] - st.px[j]) >> 4;
      const dy = (st.ey[e] - st.py[j]) >> 4;
      const q = (dx * dx + dy * dy) >> 14;
      if (q > 4096) continue;
      const gj = (st.g[j] * st.fd[j]) >> 12;
      const s = (((SWT[q] * gj) >> 12) * swk) >> 6;
      vx -= (dy * s) >> 16;
      vy += (dx * s) >> 16;
    }
    st.ex[e] += vx;
    st.ey[e] += vy;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [5, 2, 0, 0.06];
  const k1 = kv[0] < 5 ? 5 : kv[0] > 9 ? 9 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const nT = Math.floor(k1 + 0.5);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.nT = nT;
    init(st, t, nT);
  } else {
    st.k2s += Math.trunc(((t2 - st.k2s) * ms) / 300);
    st.k3s += Math.trunc(((t3 - st.k3s) * ms) / 300);
    st.k4s += Math.trunc(((t4 - st.k4s) * ms) / 300);
    st.nT = nT;
  }
  const sw = st.k4s;
  // the planet turns once in 260 s; the probe's height and the Sun's place drift on slow waves
  st.th = (st.th + ms * 1032) & 0x0fffffff;
  st.w1 = (st.w1 + ms * 1551) & 0x0fffffff; // 173 s
  st.w2 = (st.w2 + ms * 4401) & 0x0fffffff; // 61 s
  st.w3 = (st.w3 + ms * 1272) & 0x0fffffff; // 211 s
  st.w4 = (st.w4 + ms * 3016) & 0x0fffffff; // 89 s
  st.w5 = (st.w5 + ms * 1959) & 0x0fffffff; // 137 s
  // the view: 68 degrees up, down to 32 or up to 90 by the knob, plus up to 8.5 of drift
  const lv = 49516 + ((st.k3s * (st.k3s < 0 ? 26214 : 16020)) >> 12) + ((sinA(st.w1 >> 10) * 4369) >> 14) + ((sinA(st.w2 >> 10) * 1820) >> 14);
  const lvc = lv > 65536 ? 65536 : lv;
  st.lvc = lvc;
  st.sL = sinA(lvc);
  st.cL = cosA(lvc);
  // the Sun: -6 degrees plus 9 a step, 3 of drift; its azimuth 55 degrees toward the probe, 16 of drift
  const el = -4369 + ((st.k2s * 6554) >> 10) + ((sinA(st.w5 >> 10) * 2185) >> 14);
  st.ce = cosA(el);
  st.se = sinA(el);
  const az = -40050 + ((sinA(st.w3 >> 10) * 8738) >> 14) + ((sinA(st.w4 >> 10) * 2913) >> 14);
  st.azv = az;
  st.ca0 = cosA(az);
  st.sa0 = sinA(az);
  st.s0 = (st.ce * st.ca0) >> 14;
  st.s1 = (st.ce * st.sa0) >> 14;
  st.s2 = st.se;
  const rot = ((st.th >> 10) - az) & 262143;
  st.rotC = cosA(rot);
  st.rotS = sinA(rot);
  st.rot1024 = rot >> 8;
  st.swirl = sw;

  // storms: strength wanders, size follows how many there are, fades in and out
  for (let i = 0; i < NC; i++) {
    if (st.cs[i] === 0) continue;
    st.tsn[i] += ms;
    if (due(t, st.gN[i])) {
      st.gT[i] = st.cc[i] ? 4300 + (rnd() % 1200) : 3300 + (rnd() % 1600);
      st.gN[i] = t + 9000 + (rnd() % 14000);
    }
    st.g[i] += Math.trunc(((st.gT[i] - st.g[i]) * ms) / 6000);
    const aT = sizeOf(st, i, st.nT, sw);
    st.ca[i] += Math.trunc(((aT - st.ca[i]) * ms) / 3000);
    if (st.cs[i] === 2) {
      st.fd[i] += ms;
      if (st.fd[i] > 4096) st.fd[i] = 4096;
      const r2 = (st.px[i] >> 4) * (st.px[i] >> 4) + (st.py[i] >> 4) * (st.py[i] >> 4);
      const rr = (RING[st.nT - 5] >> 4) + 300;
      if (st.tsn[i] > 6000 && r2 < rr * rr) {
        st.cs[i] = 1;
        st.tsn[i] = 0;
      }
      if (st.tsn[i] > 40000) {
        st.cs[i] = 1;
        st.tsn[i] = 0;
      }
    } else if (st.cs[i] === 3) {
      st.fd[i] -= Math.floor((ms * 4096) / 14000);
      if (st.fd[i] <= 0) st.cs[i] = 0;
    }
    const spin = 256 + ((sw * 160) >> 12);
    st.psi[i] = (st.psi[i] + ((ms * st.om[i] * spin) >> 8)) & 1048575;
    st.psf[i] = (st.psf[i] + ((ms * st.omf[i] * spin) >> 8)) & 1048575;
  }
  // how many ring the pole, and whether one should come or go
  let nRing = 0;
  let nIn = 0;
  let nOut = 0;
  for (let i = 0; i < NC; i++) {
    if (st.cs[i] === 0 || st.cc[i]) continue;
    if (st.cs[i] === 3) nOut++;
    else nRing++;
    if (st.cs[i] === 2) nIn++;
  }
  if (nRing < st.nT && nIn === 0 && due(t, st.nextNewKnob)) {
    spawnStorm(st, t);
    st.nextNewKnob = t + 1500;
  } else if (nRing > st.nT && nOut === 0 && nIn === 0 && due(t, st.hold)) {
    let w = -1;
    for (let i = 0; i < NC; i++)
      if (st.cs[i] === 1 && !st.cc[i] && (w < 0 || st.g[i] < st.g[w])) w = i;
    if (w >= 0) {
      st.cs[w] = 3;
      st.tsn[w] = 0;
    }
  }
  if (due(t, st.nextNew)) {
    if (nRing === st.nT && nIn === 0 && nOut === 0) {
      spawnStorm(st, t);
      st.hold = t + 48000;
    }
    st.nextNew = t + 100000 + (rnd() % 70000);
  }
  // motion in fixed steps
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st, sw);
  }
  // eddies and towers come and go
  for (let e = 0; e < NE; e++) {
    if (st.es[e] === 0) continue;
    st.ep[e] = (st.ep[e] + ms * st.eo[e]) & 1048575;
    const age = (t - st.et[e]) | 0;
    const r2 = (st.ex[e] >> 4) * (st.ex[e] >> 4) + (st.ey[e] >> 4) * (st.ey[e] >> 4);
    if (age > st.el[e] || r2 > 8000000) st.es[e] = 0;
  }
  if (due(t, st.nextEd)) {
    spawnEddy(st, t);
    st.nextEd = t + 500 + (rnd() % (900 - ((sw * 300) >> 12)));
  }
  for (let k = 0; k < NT; k++) {
    if (st.ts[k] === 0) continue;
    if (((t - st.tt[k]) | 0) > st.tl[k] || st.cs[st.tc[k]] !== 1) st.ts[k] = 0;
  }
  if (due(t, st.nextTw)) {
    spawnTower(st, t);
    st.nextTw = t + 1100 + (rnd() % 1900);
  }
  // lightning in the towers, seen only where the storm is in night; the swirl makes it come more often
  for (let f = 0; f < NF; f++) {
    if (st.fsOn[f] === 0) continue;
    if (((t - st.fsT[f]) | 0) >= st.fsL[f] || st.ts[st.fsK[f]] === 0) st.fsOn[f] = 0;
  }
  if (due(t, st.nextFl)) {
    let f = -1;
    for (let j = 0; j < NF; j++)
      if (st.fsOn[j] === 0) {
        f = j;
        break;
      }
    let k = rnd() % NT;
    let n = 0;
    while (st.ts[k] === 0 && n < NT) {
      k = (k + 1) % NT;
      n++;
    }
    if (f >= 0 && st.ts[k] !== 0) {
      st.fsOn[f] = 1;
      st.fsK[f] = k;
      st.fsT[f] = t | 0;
      st.fsL[f] = 300 + (rnd() % 260);
    }
    st.nextFl = t + 400 + (rnd() % (1700 - ((sw * 700) >> 12)));
  }
}

// one storm's spiral into the height map
function drawStorm(st, i) {
  const X = st.px[i] >> 4;
  const Y = st.py[i] >> 4;
  const U = (X * st.rotC - Y * st.rotS) >> 14;
  const V = (X * st.rotS + Y * st.rotC) >> 14;
  const cu = ((U + MAPR) * 2979) >> 14; // Q4 cells
  const cv = ((V + MAPR) * 2979) >> 14;
  const ar = (st.ca[i] * 2979) >> 14;
  if (ar < 8) return;
  const lim = (ar * 346) >> 8;
  let i0 = (cu - lim) >> 4;
  let i1 = (cu + lim) >> 4;
  let j0 = (cv - lim) >> 4;
  let j1 = (cv + lim) >> 4;
  if (i0 < 0) i0 = 0;
  if (j0 < 0) j0 = 0;
  if (i1 > 63) i1 = 63;
  if (j1 > 63) j1 = 63;
  const invq = Math.floor(16777216 / (ar * ar));
  const sw = st.swirl;
  const gf = (st.g[i] * st.fd[i]) >> 16; // Q8 of 1
  const armA = (gf * (250 + ((sw * 80) >> 12))) >> 8;
  const eyeA = (gf * (230 + ((sw * 120) >> 12))) >> 8;
  const eyeD = sw > 0 ? (gf * ((sw * 300) >> 12)) >> 8 : 0;
  const filA = (gf * (44 - ((sw * 36) >> 12))) >> 8;
  const bodyA = (gf * 150) >> 8; // the storm's cloud deck stands above the haze
  const pit = (st.pit[i] * (256 + ((sw * 100) >> 12))) >> 8;
  const m = st.arm[i];
  const ph0 = (st.psi[i] >> 10) + m * st.rot1024;
  const phf = (st.psf[i] >> 10) + (2 * m + 1) * st.rot1024;
  const pal = st.pal[i];
  const own = st.fd[i] >> 4;
  for (let j = j0; j <= j1; j++) {
    const dv = j * 16 + 8 - cv;
    const dv2 = dv * dv;
    const row = j * 64;
    for (let k = i0; k <= i1; k++) {
      const du = k * 16 + 8 - cu;
      const q = ((du * du + dv2) * invq) >> 16;
      if (q >= QMAX) continue;
      const ang = atan2q(dv, du);
      const lg = LG[q];
      const sp = SPW[(m * ang + ((pit * lg) >> 4) - ph0) & 1023];
      const fl = SIN[((2 * m + 1) * ang + ((pit * lg * 3) >> 5) - phf) & 1023] >> 7;
      const h = ((ENV[q] * (((sp * armA) >> 8) + bodyA)) >> 8) + ((EYE[q] * eyeA) >> 8) - ((EYD[q] * eyeD) >> 8) + ((((ENV[q] * fl) >> 8) * filA) >> 8);
      const c = row + k;
      st.MH[c] += h;
      const w = (OWN[q] * own) >> 8;
      if (w > st.MW[c]) {
        st.MW[c] = w;
        st.MI[c] = pal;
      }
    }
  }
}

function drawEddy(st, e, t) {
  const X = st.ex[e] >> 4;
  const Y = st.ey[e] >> 4;
  const U = (X * st.rotC - Y * st.rotS) >> 14;
  const V = (X * st.rotS + Y * st.rotC) >> 14;
  const cu = ((U + MAPR) * 2979) >> 14;
  const cv = ((V + MAPR) * 2979) >> 14;
  const ar = (st.ea[e] * 2979) >> 14;
  if (ar < 6) return;
  const age = (t - st.et[e]) | 0;
  const life = st.el[e];
  let fx = Math.floor((age * 64) / life);
  fx = fx < 0 ? 0 : fx > 64 ? 64 : fx;
  const env = 256 - BUMP[fx < 32 ? 32 - fx : fx - 32]; // 0 at birth and death
  const amp = (env * (70 + ((-st.swirl * 30) >> 12))) >> 8;
  const lim = (ar * 346) >> 8;
  let i0 = (cu - lim) >> 4;
  let i1 = (cu + lim) >> 4;
  let j0 = (cv - lim) >> 4;
  let j1 = (cv + lim) >> 4;
  if (i0 < 0) i0 = 0;
  if (j0 < 0) j0 = 0;
  if (i1 > 63) i1 = 63;
  if (j1 > 63) j1 = 63;
  const invq = Math.floor(16777216 / (ar * ar));
  const ph = (st.ep[e] >> 10) + 2 * st.rot1024;
  for (let j = j0; j <= j1; j++) {
    const dv = j * 16 + 8 - cv;
    for (let k = i0; k <= i1; k++) {
      const du = k * 16 + 8 - cu;
      const q = ((du * du + dv * dv) * invq) >> 16;
      if (q >= QMAX) continue;
      const ang = atan2q(dv, du);
      const sp = SPW[(2 * ang + ((40 * LG[q]) >> 4) - ph) & 1023];
      st.MH[j * 64 + k] += (((ENV[q] * sp) >> 8) * amp) >> 8;
    }
  }
}

// where tower k stands on the map, in sixteenths of a cell: it rides its storm's arms
function towerCell(st, k) {
  const i = st.tc[k];
  const X = st.px[i] >> 4;
  const Y = st.py[i] >> 4;
  const U = (X * st.rotC - Y * st.rotS) >> 14;
  const V = (X * st.rotS + Y * st.rotC) >> 14;
  const an = (st.ta0[k] + (((st.psi[i] >> 10) / st.arm[i]) | 0) + st.rot1024) & 1023;
  const rr = (st.ca[i] * st.tr0[k]) >> 8;
  const tu = U + ((SIN[(an + 256) & 1023] * rr) >> 14);
  const tv = V + ((SIN[an] * rr) >> 14);
  st.tcu = ((tu + MAPR) * 2979) >> 14;
  st.tcv = ((tv + MAPR) * 2979) >> 14;
}

function drawTower(st, k, t) {
  const age = (t - st.tt[k]) | 0;
  const life = st.tl[k];
  // rises in the first sixth, then sinks
  let f;
  const rise = (life / 6) | 0;
  if (age < rise) f = Math.floor((age * 256) / rise);
  else f = Math.floor(((life - age) * 256) / (life - rise));
  f = f < 0 ? 0 : f > 256 ? 256 : f;
  f = (f * f) >> 8;
  towerCell(st, k);
  const cu = st.tcu;
  const cv = st.tcv;
  const ar = st.trd[k];
  const hh = (st.th0[k] * f) >> 8;
  const i0 = (cu - ar) >> 4;
  const i1 = (cu + ar) >> 4;
  const j0 = (cv - ar) >> 4;
  const j1 = (cv + ar) >> 4;
  const invq = Math.floor(65536 / (ar * ar));
  for (let j = j0 < 0 ? 0 : j0; j <= (j1 > 63 ? 63 : j1); j++) {
    const dv = j * 16 + 8 - cv;
    for (let kk = i0 < 0 ? 0 : i0; kk <= (i1 > 63 ? 63 : i1); kk++) {
      const du = kk * 16 + 8 - cu;
      const q = ((du * du + dv * dv) * invq) >> 8;
      if (q >= 256) continue;
      st.MH[j * 64 + kk] += (TOW[q] * hh) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || params.st.first) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const MH = st.MH;
  const MI = st.MI;
  const MW = st.MW;
  // the map takes two frames: the storms are drawn on one and lit on the next
  st.fc = (st.fc + 1) | 0;
  const both = !st.mapOk;
  st.mapOk = true;
  if (both || (st.fc & 1) === 0) {
    MH.fill(0);
    MI.fill(0);
    MW.fill(0);
    for (let i = 0; i < NC; i++) if (st.cs[i] !== 0) drawStorm(st, i);
    for (let e = 0; e < NE; e++) if (st.es[e] !== 0) drawEddy(st, e, t);
    for (let k = 0; k < NT; k++) if (st.ts[k] !== 0) drawTower(st, k, t);
  }

  // light the map: Lambert on the slope toward the Sun, and a shadow swept from the Sun's side
  const ce = st.ce;
  const se = st.se;
  const MRG = st.MRG;
  const MB = st.MB;
  for (let j = 0; j < (both || (st.fc & 1) === 1 ? 64 : 0); j++) {
    const row = j * 64;
    let hor = -100000;
    for (let i = ROWB[j]; i >= ROWA[j]; i--) {
      const c = row + i;
      const wz = WT[c];
      const u = (2 * i + 1) * 44 - MAPR;
      const sp = (u * ce + wz * se) >> 14;
      const h = MH[c];
      const hl = i > 0 ? MH[c - 1] : h;
      const hr = i < 63 ? MH[c + 1] : h;
      let hidx = (h + 128) >> 3;
      hidx = hidx < 0 ? 0 : hidx > 63 ? 63 : hidx;
      const pb = (MI[c] * 64 + hidx) * 3;
      let r = 0;
      let g = 0;
      let b = 0;
      if (sp > 0) {
        const sl = TANT[sp >> 3 > 512 ? 512 : sp >> 3];
        hor = (hor > hr ? hor : hr) - sl;
        let sh = ((hor - h) * 3) >> 1;
        sh = sh < 0 ? 0 : sh > 256 ? 256 : sh;
        const L = sp - (((hr - hl) * ce) >> 11);
        const f = lit(L);
        const amb = (lit(sp) * 34) >> 8;
        const lv = ((((f * (256 - sh)) >> 8) * 360) >> 8) + amb;
        const wi = sp >> 6 > 64 ? 64 : sp >> 6;
        r = (((PAL[pb] * lv) >> 8) * LCR[wi]) >> 8;
        g = (((PAL[pb + 1] * lv) >> 8) * LCG[wi]) >> 8;
        b = (((PAL[pb + 2] * lv) >> 8) * LCB[wi]) >> 8;
      } else {
        hor = -100000;
        // a tall top still catches the Sun past the terminator
        const tl = sp + ((h * 3) >> 2);
        if (tl > 0 && h > 0) {
          const lv = tl > 200 ? 50 : ((tl * 50) / 200) | 0;
          r = (PAL[pb] * lv) >> 8;
          g = (((PAL[pb + 1] * lv) >> 8) * 150) >> 8;
          b = (((PAL[pb + 2] * lv) >> 8) * 80) >> 8;
        }
      }
      MRG[c] = (r > 255 ? 255 : r) | ((g > 255 ? 255 : g) << 16);
      MB[c] = b > 255 ? 255 : b;
    }
  }
  // the lightning lights the cloud round its tower from inside, where no sunlight reaches
  for (let f = 0; f < (both || (st.fc & 1) === 1 ? NF : 0); f++) {
    if (st.fsOn[f] === 0) continue;
    const age = (t - st.fsT[f]) | 0;
    let ix = Math.floor((age * 32) / st.fsL[f]);
    ix = ix < 0 ? 0 : ix > 32 ? 32 : ix;
    const env = FLP[ix];
    if (env === 0) continue;
    towerCell(st, st.fsK[f]);
    const cu = st.tcu;
    const cv = st.tcv;
    const j0 = (cv - 80) >> 4;
    const j1 = (cv + 80) >> 4;
    for (let j = j0 < 0 ? 0 : j0; j <= (j1 > 63 ? 63 : j1); j++) {
      const dv = j * 16 + 8 - cv;
      const ia = (cu - 80) >> 4;
      const ib = (cu + 80) >> 4;
      for (let i = ia < ROWA[j] ? ROWA[j] : ia; i <= (ib > ROWB[j] ? ROWB[j] : ib); i++) {
        const du = i * 16 + 8 - cu;
        const q = ((du * du + dv * dv) * 10) >> 8; // 256 five cells out
        if (q >= 256) continue;
        const c = j * 64 + i;
        const sp = (((2 * i + 1) * 44 - MAPR) * ce + WT[c] * se) >> 14;
        if (sp > 60) continue;
        // brighter where the cloud stands higher
        let hidx = (MH[c] + 128) >> 3;
        hidx = hidx < 0 ? 0 : hidx > 63 ? 63 : hidx;
        const a = (((env * (256 - q)) >> 8) * (64 + PAL[(MI[c] * 64 + hidx) * 3 + 1])) >> 8;
        const v = MRG[c];
        const r = (v & 0xffff) + ((a * 170) >> 8);
        const g = (v >>> 16) + ((a * 196) >> 8);
        const b = MB[c] + a;
        MRG[c] = (r > 255 ? 255 : r) | ((g > 255 ? 255 : g) << 16);
        MB[c] = b > 255 ? 255 : b;
      }
    }
  }

  // the panel's geometry: eight rows a frame as the probe and the Sun drift, all of it when a knob moves the view
  const dl = st.lvc - st.gLv;
  const da = st.azv - st.gAz;
  if (!st.gOk || dl > 182 || dl < -182 || da > 182 || da < -182) {
    buildRows(st, 0, H);
    st.gOk = true;
    st.gLv = st.lvc;
    st.gAz = st.azv;
    st.gRow = 0;
  } else {
    if (st.gRow === 0) {
      st.gLv = st.lvc;
      st.gAz = st.azv;
    }
    buildRows(st, st.gRow, st.gRow + 8);
    st.gRow = (st.gRow + 8) & 127;
  }

  // the zones' drift by latitude this frame
  const BD = st.BD;
  const tw = (t >> 6) & 0x3ffffff;
  for (let i = 0; i <= 512; i++) BD[i] = (Math.imul(tw, BWD[i]) >> 8) & 1023;

  const GC = st.GC;
  const GF = st.GF;
  const GW = st.GW;
  const GM = st.GM;
  const GU = st.GU;
  const GZ = st.GZ;
  const GB = st.GB;
  const GL = st.GL;
  const r1024 = (st.th >> 18) & 1023;
  const PBR = st.PBR;
  const PBG = st.PBG;
  const PBB = st.PBB;
  const PBY = st.PBY;
  let p = 0;
  for (let y = 0; y < H; y++) {
    // a zone's colour is worked out once for each two by two block of LEDs
    if ((y & 1) === 0) PBY.fill(-1);
    let hb = -2;
    let br = 0;
    let bg = 0;
    let bb = 0;
    for (let x = 0; x < W; x++, p++) {
      let r = 0;
      let g = 0;
      let b = 0;
      const mu = GM[p];
      if (mu === 255) {
        const k = GB[p];
        if (k < 160) {
          // the glow just past the limb, lit where the Sun reaches the limb below it
          const sp = (GU[p] * ce + GZ[p] * se) >> 14;
          const hl = sp + 200;
          if (hl > 0) {
            const q = ((hl > 2000 ? 2000 : hl) * GLW[k]) >> 11;
            r = (q * 110) >> 8;
            g = (q * 140) >> 8;
            b = (q * 200) >> 8;
          }
        }
      } else {
        const sp = (GU[p] * ce + GZ[p] * se) >> 14;
        const wm = GW[p];
        if (wm > 0) {
          const c = GC[p];
          const fx = GF[p] & 255;
          const fy = GF[p] >> 8;
          const w00 = ((256 - fx) * (256 - fy)) >> 8;
          const w10 = (fx * (256 - fy)) >> 8;
          const w01 = ((256 - fx) * fy) >> 8;
          const w11 = (fx * fy) >> 8;
          const sm = (Math.imul(MRG[c], w00) + Math.imul(MRG[c + 1], w10) + Math.imul(MRG[c + 64], w01) + Math.imul(MRG[c + 65], w11)) >>> 0;
          r = (sm & 0xffff) >> 8;
          g = sm >>> 24;
          b = (MB[c] * w00 + MB[c + 1] * w10 + MB[c + 64] * w01 + MB[c + 65] * w11) >> 8;
        }
        if (wm < 256) {
          // the zones and belts
          const pi = x >> 1;
          if ((y & 1) === 1 && PBY[pi] === y - 1) {
            br = PBR[pi];
            bg = PBG[pi];
            bb = PBB[pi];
          } else if ((x & 1) === 0 || hb !== x - 1) {
            let bi = GB[p];
            const lp = (GL[p] - r1024 - BD[bi]) & 1023;
            const wv = BWV[bi];
            if (wv > 0) {
              bi += ((SIN[(lp * 5 + bi * 3) & 1023] * wv) >> 14) + ((SIN[(lp * 9 + bi * 7) & 1023] * wv) >> 15);
              bi = bi < 0 ? 0 : bi > 512 ? 512 : bi;
            }
            const f = lit(sp);
            const wi = sp >> 6 < 0 ? 0 : sp >> 6 > 64 ? 64 : sp >> 6;
            br = (((BR[bi] * f) >> 8) * LCR[wi]) >> 8;
            bg = (((BG[bi] * f) >> 8) * LCG[wi]) >> 8;
            bb = (((BB[bi] * f) >> 8) * LCB[wi]) >> 8;
            hb = x;
            if ((y & 1) === 0) {
              PBR[pi] = br;
              PBG[pi] = bg;
              PBB[pi] = bb;
              PBY[pi] = y;
            }
          }
          r = (r * wm + br * (256 - wm)) >> 8;
          g = (g * wm + bg * (256 - wm)) >> 8;
          b = (b * wm + bb * (256 - wm)) >> 8;
        }
        const ld = LD[mu];
        r = (r * ld) >> 8;
        g = (g * ld) >> 8;
        b = (b * ld) >> 8;
        // the haze over the limb, lit where the Sun reaches it
        const hz = HZ[mu];
        if (hz > 0) {
          const hl = sp + 260;
          if (hl > 0) {
            const q = ((hl > 2000 ? 2000 : hl) * hz) >> 11;
            r += (q * 120) >> 8;
            g += (q * 150) >> 8;
            b += (q * 200) >> 8;
          }
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}

// rows y0 to y1 of the panel's geometry, at this frame's view and Sun azimuth
function buildRows(st, y0, y1) {
  const sL = st.sL;
  const cL = st.cL;
  const ca0 = st.ca0;
  const sa0 = st.sa0;
  for (let y = y0; y < y1; y++) {
    const dy8 = CY8 - (8 * y + 4);
    const sy = (dy8 * SXM) >> 10;
    const sy2 = sy * sy;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const dx8 = 8 * x + 4 - CX8;
      const sx = (dx8 * SXM) >> 10;
      const d2 = sx * sx + sy2;
      if (d2 < 16777216) {
        const sz = SQ[(16777216 - d2) >> 12];
        const X = sx;
        const Y = (sy * sL - sz * cL) >> 14;
        const Z = (sy * cL + sz * sL) >> 14;
        const U = (X * ca0 + Y * sa0) >> 14;
        const V = (Y * ca0 - X * sa0) >> 14;
        const rho2 = U * U + V * V;
        let wm = 0;
        if (Z > 0) {
          if (rho2 <= IN2) wm = 256;
          else if (rho2 < OUT2) wm = (((OUT2 - rho2) >> 6) * 669) >> 16;
        }
        st.GW[p] = wm;
        st.GM[p] = sz >> 6;
        st.GU[p] = U;
        st.GZ[p] = Z;
        if (wm > 0) {
          const fu = (((U + MAPR) * 2979) >> 10) - 128;
          const fv = (((V + MAPR) * 2979) >> 10) - 128;
          let i0 = fu >> 8;
          let j0 = fv >> 8;
          let fx = fu & 255;
          let fy = fv & 255;
          if (i0 < 0) {
            i0 = 0;
            fx = 0;
          } else if (i0 > 62) {
            i0 = 62;
            fx = 255;
          }
          if (j0 < 0) {
            j0 = 0;
            fy = 0;
          } else if (j0 > 62) {
            j0 = 62;
            fy = 255;
          }
          st.GC[p] = j0 * 64 + i0;
          st.GF[p] = fx | (fy << 8);
        }
        if (wm < 256) {
          st.GB[p] = (ASN[(Z >> 3) + 512] + 1024) >> 2;
          st.GL[p] = atan2q(Y >> 3, X >> 3);
        }
      } else {
        const k = (d2 - 16777216) >> 14;
        st.GM[p] = 255;
        st.GB[p] = k < 160 ? k : 160;
        if (k < 160) {
          const Y = (sy * sL) >> 14;
          st.GU[p] = (sx * ca0 + Y * sa0) >> 14;
          st.GZ[p] = (sy * cL) >> 14;
        }
      }
    }
  }
}
