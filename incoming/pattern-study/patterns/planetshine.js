// ===== Patternflow pattern =====
// Title:   Planetshine
// Family:  planetshine
// Idea:    A double planet seen from a probe that keeps their orbit nearly edge on, a blue ocean world under drifting cloud and a smaller ochre desert world, locked face to face and swinging round each other while the Sun stands off to one side: each day side is lit by the Sun, and each night side by the other world's day, so the ocean world's night clouds glow a warm ash with the desert world's face shining gold in the sea between them, and the desert world's night plains glow pale blue, brightest when the partner hangs full beyond the night side and gone when it slips into shadow; twice a year the Sun comes into the plane of their orbit and they eclipse each other, the desert world's shadow a black disc on the ocean and the ocean world's shadow turning the desert copper, while between the seasons the terminators lean left and right and the near world crosses the far one as a dark limb on its glow; where no light reaches a night side, a faint ring of airglow, green on the ocean world and red on the desert world, keeps the dark half round.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the ashen glow of the young Moon that Leonardo da Vinci put down in the Codex Leicester (about 1510) to sunlight thrown back by the Earth's seas, turned round so that each of two worlds lights the other's night; the mutual events of Pluto and Charon that astronomers watched from 1985 to 1990 while the pair's orbit was edge on to us, when each passed across and behind the other and through its shadow; the thin green airglow along the Earth's night limb in photographs taken from orbit (all from memory, not checked); the worlds, their colours and their weather are made up; the partner's light is its albedo times the Lambert sphere's phase function times its radius over the distance squared, the shadows are the two cylinders cut by each surface, the ocean world's shadow is copper where its air bends sunlight in; original, pattern round 427
// Round:   427
// ===============================
// @matrix 64x128
// @knobs Gap=-1..1, Phase=0..4, Tilt=-1..1, Weather=-1..1
//
// Knob 1: Gap. How far apart the two worlds are, from 2.2 to 4.4 radii of the ocean world. Close, they are large, swing round each other in 37 seconds and light each other's nights brightly; at 0 they are 2.7 radii apart and go round in 50 seconds; far, they are small, take 104 seconds and the night glow is faint.
// Knob 2: Phase. Where the Sun stands, from 30 degrees behind the probe to 150 degrees round beside the worlds. At 0 both are gibbous and little night shows; at 2 the Sun is a little past the side and each world is just under half lit; at 4 both are thin crescents and almost all you see is the night side and its borrowed light.
// Knob 3: Tilt. How far the worlds' orbit leans from their path round the Sun, which sets how far the Sun swings left and right of their orbit over the year. At -1 it never leaves the plane, the terminators stand still and the worlds eclipse each other on every pass; at 0 it swings 50 degrees and the eclipses come in two seasons a year; at 1 it swings 90 degrees and the eclipses are short.
// Knob 4: Weather. Cloud on the ocean world and dust on the desert world. At -1 the sea is nearly clear and dark, so it throws little light on the desert world's night and the Sun's glint shows; at 0.06 clouds cover about two fifths; past a quarter dust starts to rise over the desert's lowlands, and at 1 the ocean world is overcast, a bright ball whose light washes the desert night blue, and the desert is veiled in pale dust.

const W = 64;
const H = 128;
const TW = 128; // texture columns round each world
const TH = 64; // texture rows, pole to pole in equal steps of latitude
const NZN = 4097;
const NLAT = 4097;
const CP = 40000; // life of each of the two cloud layers, ms; they cross fade half a life apart
const YMS = 83000; // the year, ms
const MA = 2700; // the ocean world's share of the mass, Q12
const MB = 1396; // the desert world's share, denser rock on a smaller ball
const RBQ = 192; // the desert world's radius, Q8 of the ocean world's
const FIT = 56; // LEDs from the middle of the pair to either far edge, at the widest of its swing
const LC16 = 6400; // the probe's distance, 1/16 LED
const PEN = 22; // width of a shadow's edge, 1/16 LED
const SPIN = 71000; // the ocean world's day, ms

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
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

// the arc tangent of q/256 for q from 0 to 256, in 1/65536 of a turn, by halving on the interpolated sine
const ATQ = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  let lo = 0;
  let hi = 8192;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) * 256 <= q * cos16(m)) lo = m;
    else hi = m;
  }
  ATQ[q] = lo;
}
// 2^22 over a whole number, so that a ratio is one multiply
const RC22 = new Int32Array(513);
for (let i = 1; i < 513; i++) RC22[i] = Math.floor(4194304 / i);
// the angle of (u, v), u and v in Q14, in 1/65536 of a turn
function atan16(v, u) {
  let ax = (u < 0 ? -u : u) >> 5;
  let ay = (v < 0 ? -v : v) >> 5;
  if (ax > 512) ax = 512;
  if (ay > 512) ay = 512;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const q = (ay * RC22[ax]) >> 6;
    const i = q >> 8;
    a = i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8);
  } else {
    const q = (ax * RC22[ay]) >> 6;
    const i = q >> 8;
    a = 16384 - (i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8));
  }
  if (u < 0) a = 32768 - a;
  if (v < 0) a = 65536 - a;
  return a & 65535;
}

// the depth of the sphere at r squared (Q28 in steps of 2^16): sqrt(1 - r^2) in Q14
const NZ = new Int32Array(NZN);
for (let i = 0; i < NZN; i++) NZ[i] = isqrt((4096 - i) * 65536);

// the latitude of a sine of latitude (steps of 8 in Q14) as a texture row in Q8, row centres on whole numbers
const LATT = new Int32Array(NLAT);
for (let i = 0; i < NLAT; i++) {
  const s = i * 8 - 16384;
  let lo = -16384;
  let hi = 16384;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) <= s) lo = m;
    else hi = m;
  }
  const q = ((lo + 16384) >> 1) - 128;
  LATT[i] = q < 0 ? 0 : q > (TH - 1) * 256 ? (TH - 1) * 256 : q;
}

// the Lambert sphere's phase function, how bright a lit ball looks from an angle whose cosine is (i - 128)/128, Q12
const PHF = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i * 128 - 16384;
  let lo = 0;
  let hi = 32768;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cos16(m) >= c) lo = m;
    else hi = m;
  }
  const ar = (lo * 6434) >> 12; // the angle in radians, Q14
  const f = Math.floor((sin16(lo) * 16384 + (51472 - ar) * c) / 51472);
  PHF[i] = f < 0 ? 0 : f >> 2;
}

// the panel's brightness of a linear light (Q12): its square root, 190 at full sun on white
const TONE = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) TONE[i] = (190 * isqrt(i * 4096)) >> 12;

// the desert world's light by the sun's height mu (Q14 in steps of 16): mu to the 3/4, a flatter ball than Lambert's
const LS = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const x = i * 16;
  const s = isqrt(x * 16384);
  LS[i] = isqrt(x * s);
}
// the ocean world's thin air at the limb by 1 - depth (Q14 in steps of 128), Q8
const RIM = new Int32Array(129);
for (let i = 0; i < 129; i++) {
  const q = 128 - i;
  RIM[i] = (q * q * q * q) >> 20;
}
// the line of sunsets along the ocean world's terminator, by the sun's height from -0.1 to 0.1 in steps of 64, Q8
const TWL = new Int32Array(52);
for (let i = 0; i < 52; i++) {
  const m = i * 64 - 1600;
  const d = m < -300 ? -300 - m : m + 300;
  const w = 256 - ((d * 256) / 1300 | 0);
  TWL[i] = w < 0 ? 0 : w;
}
// the Sun's glint off open sea by n.h, the top 584 steps of Q14 in fours, Q12
const GLT = new Int32Array(147);
for (let i = 0; i < 147; i++) {
  const q = (i * 256) / 146 | 0;
  const q2 = (q * q) >> 8;
  GLT[i] = (q2 * q2) >> 4;
}
// the desert world's reflection in the ocean world's night sea by n.h, a broad lobe over the top 984 steps of Q14 in eights, Q12
const GLB = new Int32Array(124);
for (let i = 0; i < 124; i++) {
  const q = (i * 256) / 123 | 0;
  GLB[i] = (q * q) >> 4;
}
// the ocean world's air seen beyond its edge, by how far out (1/16 LED), Q8
const HALO = new Int32Array(33);
for (let i = 0; i < 33; i++) {
  const q = 32 - i;
  HALO[i] = (q * q) >> 2;
}

// the desert world's colours by albedo index, Q12 linear: dark basalt, ochre highland, pale salt, frost
const BK = [0, 300, 190, 120, 70, 700, 430, 230, 150, 2000, 1280, 600, 205, 2700, 2050, 1250, 235, 3200, 2950, 2450, 255, 3500, 3450, 3400];
const BPR = new Int32Array(256);
const BPG = new Int32Array(256);
const BPB = new Int32Array(256);
const BPL = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let k = 0;
  while (k + 4 < BK.length - 4 && i > BK[k + 4]) k += 4;
  const i0 = BK[k];
  const i1 = BK[k + 4];
  const f = i1 > i0 ? (((i - i0) * 256) / (i1 - i0)) | 0 : 0;
  BPR[i] = BK[k + 1] + (((BK[k + 5] - BK[k + 1]) * f) >> 8);
  BPG[i] = BK[k + 2] + (((BK[k + 6] - BK[k + 2]) * f) >> 8);
  BPB[i] = BK[k + 3] + (((BK[k + 7] - BK[k + 3]) * f) >> 8);
  BPL[i] = (BPR[i] * 77 + BPG[i] * 150 + BPB[i] * 29) >> 8;
}

// the zonal wind of each cloud row, in 1/65536 of a texel each ms: easterlies within 20 degrees of the equator,
// westerly jets round 45 degrees, weak easterlies at the poles
const UW = new Int32Array(TH);
for (let r = 0; r < TH; r++) {
  const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384;
  UW[r] = 6 - ((cos16(la * 6) * 34) >> 14);
}
// the cloud of each row before the noise: the equatorial band, the clear subtropics, the storm belts, the poles
const LPK = [0, 34, 8, 28, 18, -60, 30, -44, 42, 26, 54, 40, 68, 8, 90, 0];
const LP = new Int32Array(TH);
for (let r = 0; r < TH; r++) {
  const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384;
  const dg = (((la < 0 ? -la : la) * 360) >> 16);
  let k = 0;
  while (k + 2 < LPK.length - 2 && dg > LPK[k + 2]) k += 2;
  const d0 = LPK[k];
  const d1 = LPK[k + 2];
  LP[r] = LPK[k + 1] + ((((LPK[k + 3] - LPK[k + 1]) * (dg - d0)) / (d1 - d0)) | 0);
}

// smoothstep of a Q14 fraction
function smooth14(f) {
  return (((f * f) >> 14) * (49152 - 2 * f)) >> 14;
}
// value noise on a cube lattice at a point of the unit sphere (Q14) times a frequency
function vnoise(px, py, pz, fq, seed) {
  const X = px * fq + 1048576;
  const Y = py * fq + 1048576;
  const Z = pz * fq + 1048576;
  const xi = X >> 14;
  const yi = Y >> 14;
  const zi = Z >> 14;
  const fx = smooth14(X & 16383);
  const fy = smooth14(Y & 16383);
  const fz = smooth14(Z & 16383);
  const c = (i, j, k) => hash(xi + i + Math.imul(zi + k, 4099), yi + j, seed) & 255;
  const x00 = c(0, 0, 0) + (((c(1, 0, 0) - c(0, 0, 0)) * fx) >> 14);
  const x10 = c(0, 1, 0) + (((c(1, 1, 0) - c(0, 1, 0)) * fx) >> 14);
  const x01 = c(0, 0, 1) + (((c(1, 0, 1) - c(0, 0, 1)) * fx) >> 14);
  const x11 = c(0, 1, 1) + (((c(1, 1, 1) - c(0, 1, 1)) * fx) >> 14);
  const y0 = x00 + (((x10 - x00) * fy) >> 14);
  const y1 = x01 + (((x11 - x01) * fy) >> 14);
  return y0 + (((y1 - y0) * fz) >> 14);
}

// two cloud fields for the ocean world and the albedo of the desert world, 128 by 64 each
const CLD = new Uint8Array(TW * TH * 2);
const BTX = new Uint8Array(TW * TH);
const DST = new Uint8Array(TW * TH); // where the desert world's dust storms rise first
function buildTex(seed) {
  // the desert world's craters: centre (Q14), the cosine of the radius's chord measure, and whether it is young
  const NCR = 20;
  const crx = new Int32Array(NCR);
  const cry = new Int32Array(NCR);
  const crz = new Int32Array(NCR);
  const crr = new Int32Array(NCR);
  for (let k = 0; k < NCR; k++) {
    const h = hash(k, 31, seed);
    const z = ((h & 32767) - 16384) | 0;
    const lo = (h >>> 15) & 65535;
    const cz = isqrt(268435456 - z * z);
    crx[k] = (cz * cos16(lo)) >> 14;
    cry[k] = (cz * sin16(lo)) >> 14;
    crz[k] = z;
    const rad = 800 + (hash(k, 32, seed) % 1500); // 4.4 to 12.6 degrees
    crr[k] = 16384 - cos16(rad);
  }
  // the great pale basin that always faces the ocean world, at longitude 0, a little north
  const bsx = cos16(1000);
  const bsz = sin16(1000);
  const bsr = 16384 - cos16(4200);
  for (let r = 0; r < TH; r++) {
    const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384;
    const sl = sin16(la);
    const cl = cos16(la);
    const dg = (((la < 0 ? -la : la) * 360) >> 16);
    for (let c = 0; c < TW; c++) {
      const lo = ((c * 2 + 1) * 65536) / (TW * 2) | 0;
      const px = (cl * cos16(lo)) >> 14;
      const py = (cl * sin16(lo)) >> 14;
      const pz = sl;
      // clouds: zonally stretched noise on top of the row's climate
      for (let l = 0; l < 2; l++) {
        const s = seed + 40 + l * 16;
        let n = vnoise(px, py, pz * 2, 3, s) * 118 + vnoise(px, py, pz * 2, 6, s + 1) * 72 + vnoise(px, py, pz * 2, 12, s + 2) * 42 + vnoise(px, py, pz * 2, 24, s + 3) * 22;
        n >>= 8;
        n = 128 + (((n - 128) * 330) >> 8) + (LP[r] >> 1);
        CLD[(l * TH + r) * TW + c] = n < 0 ? 0 : n > 255 ? 255 : n;
      }
      // the desert: highlands and dark lowland plains, a fine grain, frost at the poles
      const m = (vnoise(px, py, pz, 2, seed + 7) * 150 + vnoise(px, py, pz, 4, seed + 8) * 80 + vnoise(px, py, pz, 9, seed + 9) * 26) >> 8;
      let v;
      if (m < 100) v = 46;
      else if (m > 124) v = 168;
      else v = 46 + (((m - 100) * 122) / 24 | 0);
      v += ((vnoise(px, py, pz, 19, seed + 10) - 128) * 40) >> 8;
      for (let k = 0; k < NCR; k++) {
        const cd = (px * crx[k] + py * cry[k] + pz * crz[k]) >> 14;
        const u = 16384 - cd;
        if (u > crr[k] * 4) continue;
        const q = ((u * 256) / crr[k]) | 0; // the squared distance from the centre over the radius squared, Q8
        if (q < 200) v -= 22;
        else if (q < 330) v += 44;
        else v += ((1024 - q) * 14) >> 8;
      }
      {
        const cd = (px * bsx + pz * bsz) >> 14;
        const u = 16384 - cd;
        if (u < bsr * 2) {
          const q = ((u * 256) / bsr) | 0;
          if (q < 170) v = (v * 80 + 206 * 176) >> 8;
          else if (q < 250) v += 34;
          else if (q < 300) v -= 18;
          else if (q < 380) v += 16;
        }
      }
      if (dg > 64) {
        const e = (dg - 64) * 30 + ((vnoise(px, py, pz, 11, seed + 12) - 128) >> 1);
        if (e > 0) v += e > 240 ? 240 : e;
      }
      BTX[r * TW + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      const ds = (vnoise(px, py, pz, 2, seed + 13) * 170 + vnoise(px, py, pz, 5, seed + 14) * 86) >> 8;
      DST[r * TW + c] = ds;
    }
  }
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    phq: 0, yaq: 0, // the orbit and the year, 1/1024 of a 1/65536 turn
    wq: new Int32Array(5), al: 0, ro: 0, cx: 0, cy: 0, // the probe's five slow drifts and where they put it
    lyB: new Int32Array(2), lyO: new Int32Array(2), lyN: new Int32Array(2), // cloud layers: birth, offset, count
    // per frame, from update
    phi: 0, w0: 128,
    S: new Int32Array(3), U1: new Int32Array(3), U2: new Int32Array(3), NN: new Int32Array(3), DD: new Int32Array(3), HV: new Int32Array(3), HB: new Int32Array(3),
    AX: new Int32Array(3), B1: new Int32Array(3), B2: new Int32Array(3), spq: 0, spin: 0, // the ocean world's axis, its equator's frame, its turn
    A3: new Int32Array(3), B3: new Int32Array(3), // centres in 3-D, 1/16 LED
    axs: 0, ays: 0, ars: 0, ainv: 0, ai2: 0, ar16: 0, // screen centre, radius, 2^20 over it, 2^16 over its double, true radius
    bxs: 0, bys: 0, brs: 0, binv: 0, bi2: 0, br16: 0,
    epsA: 0, epsB: 0, gA: 0, // the partner's light on each, Q12, and the desert world's face in the sea
    shA: 0, shB: 0, // whether a shadow can fall on each this frame
    thr: 150, dust: 0,
    O0: new Int32Array(TH), O1: new Int32Array(TH), // each cloud layer's shift of each row, 1/16 texel
    par: 0, full: true, HOLD: new Uint8Array(W * H * 3), // a third of the LEDs are shaded each frame, the rest keep the last
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  buildTex(st.seed);
  st.built = true;
}

// the probe drifts on five periods that share no small multiple with each other or with the orbit, ms
const WP = [137000, 37000, 89000, 61000, 113000];
const WQ0 = [25546, 16340, 25130, 37230, 16080]; // where each drift starts, 1/65536 of a turn

function cloudLayer(st, l, t) {
  const n = st.lyN[l];
  st.lyO[l] = hash(n, 50 + l, st.seed) & 2047;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.phq = 23665 << 10; // the ocean world above, the desert world below and a little nearer
    st.yaq = 16384 << 10; // the Sun at the far end of its swing, out of the eclipse season
    for (let i = 0; i < 5; i++) st.wq[i] = WQ0[i] << 10;
    st.lyB[0] = (t - 14000) | 0;
    st.lyB[1] = (t - 34000) | 0;
    st.lyN[0] = 0;
    st.lyN[1] = 1;
    cloudLayer(st, 0, t);
    cloudLayer(st, 1, t);
  } else {
    st.par = st.par === 2 ? 0 : st.par + 1;
    st.k1s += ((t1 - st.k1s) * ms / 300) | 0;
    st.k2s += ((t2 - st.k2s) * ms / 300) | 0;
    st.k3s += ((t3 - st.k3s) * ms / 300) | 0;
    st.k4s += ((t4 - st.k4s) * ms / 300) | 0;
  }
  for (let i = 0; i < 5; i++) st.wq[i] = (st.wq[i] + ms * ((67108864 / WP[i]) | 0)) & 67108863;
  // the frame turned up to 31 degrees and the orbit opened 4 to 24 degrees
  st.ro = (sin16(st.wq[0] >> 10) * 4000 + sin16(st.wq[1] >> 10) * 1640) >> 14;
  st.al = 2500 + ((sin16(st.wq[4] >> 10) * 1800) >> 14);
  for (let l = 0; l < 2; l++) {
    if (((t - st.lyB[l]) | 0) >= CP) {
      st.lyB[l] = (st.lyB[l] + CP) | 0;
      st.lyN[l] += 2;
      cloudLayer(st, l, t);
    }
  }

  // the gap, in Q8 of the ocean world's radius, and Kepler's period for it
  const dq = 691 + (st.k1s < 0 ? (st.k1s * 128) >> 12 : (st.k1s * 435) >> 12);
  const pms = ((((50000 * dq) / 691) | 0) * isqrt(dq * 4096) / 1682) | 0;
  st.phq = (st.phq + ms * ((67108864 / pms) | 0)) & 67108863;
  st.yaq = (st.yaq + ms * ((67108864 / YMS) | 0)) & 67108863;
  const phi = st.phq >> 10;
  const ya = st.yaq >> 10;
  st.phi = phi;

  // the probe's frame: the orbit plane holds U1 (up the panel, turned by the roll) and U2 (mostly toward the probe)
  const sr = sin16(st.ro);
  const cr = cos16(st.ro);
  const sa = sin16(st.al);
  const ca = cos16(st.al);
  const U1 = st.U1;
  const U2 = st.U2;
  const NN = st.NN;
  U1[0] = sr;
  U1[1] = cr;
  U1[2] = 0;
  U2[0] = (sa * cr) >> 14;
  U2[1] = (-sa * sr) >> 14;
  U2[2] = ca;
  NN[0] = (ca * cr) >> 14;
  NN[1] = (-ca * sr) >> 14;
  NN[2] = -sa;
  const sp = sin16(phi);
  const cp = cos16(phi);
  const DD = st.DD;
  for (let i = 0; i < 3; i++) DD[i] = (cp * U1[i] + sp * U2[i]) >> 14;
  {
    // halfway between the desert world and the probe, for its reflection in the sea
    const hx = DD[0];
    const hy = DD[1];
    const hz = DD[2] + 16384;
    const len = isqrt(hx * hx + hy * hy + hz * hz);
    const HB = st.HB;
    HB[0] = len > 0 ? (hx * 16384 / len) | 0 : 0;
    HB[1] = len > 0 ? (hy * 16384 / len) | 0 : 0;
    HB[2] = len > 0 ? (hz * 16384 / len) | 0 : 16384;
  }
  // the ocean world turns on an axis tipped 70 degrees from the orbit's, up the panel and toward the probe
  st.spq = (st.spq + ms * ((67108864 / SPIN) | 0)) & 67108863;
  st.spin = st.spq >> 10;
  {
    const AX = st.AX;
    const B1 = st.B1;
    const B2 = st.B2;
    for (let i = 0; i < 3; i++) AX[i] = (U1[i] * 14360 + U2[i] * 5580 + NN[i] * 5580) >> 14;
    const cx = (AX[1] * NN[2] - AX[2] * NN[1]) >> 14;
    const cy = (AX[2] * NN[0] - AX[0] * NN[2]) >> 14;
    const cz = (AX[0] * NN[1] - AX[1] * NN[0]) >> 14;
    const len = isqrt(cx * cx + cy * cy + cz * cz);
    B1[0] = (cx * 16384 / len) | 0;
    B1[1] = (cy * 16384 / len) | 0;
    B1[2] = (cz * 16384 / len) | 0;
    B2[0] = (AX[1] * B1[2] - AX[2] * B1[1]) >> 14;
    B2[1] = (AX[2] * B1[0] - AX[0] * B1[2]) >> 14;
    B2[2] = (AX[0] * B1[1] - AX[1] * B1[0]) >> 14;
  }

  // the Sun: its phase angle from the knob, and its swing across the orbit over the year
  const eps = 9102 + (st.k3s < 0 ? (st.k3s * 9102) >> 12 : (st.k3s * 7282) >> 12);
  const th = (eps * sin16(ya)) >> 14;
  const ph = 5461 + ((st.k2s * 5461) >> 10);
  const sP = sin16(ph);
  const cP = cos16(ph);
  const sa2 = (sP * cos16(th)) >> 14;
  const sb2 = (sP * sin16(th)) >> 14;
  const S = st.S;
  S[0] = (sa2 * U1[0] + sb2 * cr) >> 14;
  S[1] = (sa2 * U1[1] - sb2 * sr) >> 14;
  S[2] = cP;
  {
    const hx = S[0];
    const hy = S[1];
    const hz = S[2] + 16384;
    const len = isqrt(hx * hx + hy * hy + hz * hz);
    const HV = st.HV;
    if (len > 0) {
      HV[0] = (hx * 16384 / len) | 0;
      HV[1] = (hy * 16384 / len) | 0;
      HV[2] = (hz * 16384 / len) | 0;
    } else {
      HV[0] = 0;
      HV[1] = 0;
      HV[2] = 16384;
    }
  }

  // the two worlds in 3-D, 1/16 LED, about the middle of the pair's span so that it sits centred and fits the panel
  const s16 = (FIT * 16 * 512 / (dq + RBQ + 256)) | 0;
  const br16 = (s16 * RBQ) >> 8;
  const offA = (((MB * dq) >> 12) * s16) >> 8;
  const offB = (((MA * dq) >> 12) * s16) >> 8;
  const mid = (offB + br16 - offA - s16) >> 1;
  const A3 = st.A3;
  const B3 = st.B3;
  for (let i = 0; i < 3; i++) {
    A3[i] = -(((offA + mid) * DD[i]) >> 14);
    B3[i] = ((offB - mid) * DD[i]) >> 14;
  }
  st.ar16 = s16;
  st.br16 = br16;
  {
    const pa = ((LC16 << 8) / (LC16 - A3[2])) | 0;
    const pb = ((LC16 << 8) / (LC16 - B3[2])) | 0;
    const ax = (A3[0] * pa) >> 8;
    const ay = -((A3[1] * pa) >> 8);
    const bx = (B3[0] * pb) >> 8;
    const by = -((B3[1] * pb) >> 8);
    st.ars = (st.ar16 * pa) >> 8;
    st.brs = (st.br16 * pb) >> 8;
    // the pair wanders farther when it is lined up toward the probe and takes less room. Up and down it stops
    // a LED short of the edges. Side to side it may run off, since a leaning pair is often wider than the panel
    const room = (sp * sp) >> 14;
    st.cx = (sin16(st.wq[3] >> 10) * (80 + ((room * 96) >> 14))) >> 14;
    const cy = (sin16(st.wq[2] >> 10) * (112 + ((room * 448) >> 14))) >> 14;
    const yl = 16 - 1024 - (ay - st.ars < by - st.brs ? ay - st.ars : by - st.brs);
    const yh = 1024 - 16 - (ay + st.ars > by + st.brs ? ay + st.ars : by + st.brs);
    st.cy = cy < yl ? yl : cy > yh ? yh : cy;
    st.axs = 512 + st.cx + ax;
    st.ays = 1024 + st.cy + ay;
    st.ainv = (1048576 / st.ars) | 0;
    st.ai2 = (65536 / (2 * st.ars)) | 0;
    st.bxs = 512 + st.cx + bx;
    st.bys = 1024 + st.cy + by;
    st.binv = (1048576 / st.brs) | 0;
    st.bi2 = (65536 / (2 * st.brs)) | 0;
  }

  // shadows: how much of each lit face the other world covers, and whether its shadow can touch the other at all
  let litA = 256;
  let litB = 256;
  st.shA = 0;
  st.shB = 0;
  {
    // the desert world's shadow on the ocean world
    const vx = A3[0] - B3[0];
    const vy = A3[1] - B3[1];
    const vz = A3[2] - B3[2];
    const tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const pp = isqrt(p2);
      if (pp < st.br16 + st.ar16 + PEN) st.shA = 1;
      let f = (((st.br16 + st.ar16 - pp) * 256) / (2 * st.ar16)) | 0;
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      litA = 256 - ((f * 250) >> 8);
    }
  }
  {
    // the ocean world's shadow on the desert world
    const vx = B3[0] - A3[0];
    const vy = B3[1] - A3[1];
    const vz = B3[2] - A3[2];
    const tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const pp = isqrt(p2);
      if (pp < st.ar16 + st.br16 + PEN) st.shB = 1;
      let f = (((st.ar16 + st.br16 - pp) * 256) / (2 * st.br16)) | 0;
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      litB = 256 - ((f * 236) >> 8);
    }
  }

  // each world's light on the other's night: albedo, phase, size over distance squared, and how much is not eclipsed
  let sd = (S[0] * DD[0] + S[1] * DD[1] + S[2] * DD[2]) >> 14;
  sd = sd < -16384 ? -16384 : sd > 16384 ? 16384 : sd;
  const gB = ((RBQ << 12) / dq) | 0;
  const gA = ((256 << 12) / dq) | 0;
  const g2B = (gB * gB) >> 12;
  const g2A = (gA * gA) >> 12;
  const KB = 9000;
  const KA = 26000 + (st.k4s < 0 ? (st.k4s * 20000) >> 12 : (st.k4s * 22000) >> 12);
  st.epsA = (((((KB * PHF[(16384 - sd) >> 7]) >> 12) * g2B) >> 12) * litB) >> 8;
  st.gA = (((2600 * PHF[(16384 - sd) >> 7]) >> 12) * litB) >> 8;
  {
    // a faint glow is lifted and a strong one kept, so the desert world's night shows across more of the orbit
    const e = (((((KA * PHF[(16384 + sd) >> 7]) >> 12) * g2A) >> 12) * litA) >> 8;
    st.epsB = (e + isqrt(e * 3000)) >> 1;
  }

  // the clouds: the threshold from the knob, each layer's weight and each row's drift
  st.thr = 80 - (st.k4s < 0 ? (st.k4s * 85) >> 12 : (st.k4s * 96) >> 12);
  {
    const dA = (((st.k4s - 1000) * 256) / 3100) | 0;
    st.dust = dA < 0 ? 0 : dA > 256 ? 256 : dA;
  }
  {
    const a0 = (t - st.lyB[0]) | 0;
    const s = sin16(((a0 * 32768) / CP) | 0);
    st.w0 = (s * s) >> 20;
    const a1 = (t - st.lyB[1]) | 0;
    for (let r = 0; r < TH; r++) {
      st.O0[r] = (st.lyO[0] + ((UW[r] * a0) >> 12)) & 2047;
      st.O1[r] = (st.lyO[1] + ((UW[r] * a1) >> 12)) & 2047;
    }
  }
}

// the output of one world at one LED: colour already times coverage, and the coverage, 0 to 256
let oR = 0;
let oG = 0;
let oB = 0;
let oC = 0;

// a bilinear read of a cloud layer: column position u in 1/16 texel, row position v in Q8
function cloudAt(base, O, u, v) {
  const r0 = v >> 8;
  const r1 = r0 + 1 < TH ? r0 + 1 : r0;
  const fv = (v & 255) >> 4;
  const ua = (u + O[r0]) & 2047;
  const ub = (u + O[r1]) & 2047;
  const ca = ua >> 4;
  const cb = ub >> 4;
  const fa = ua & 15;
  const fb = ub & 15;
  const ra = base + r0 * TW;
  const rb = base + r1 * TW;
  const a0 = CLD[ra + ca];
  const a1 = CLD[ra + ((ca + 1) & 127)];
  const b0 = CLD[rb + cb];
  const b1 = CLD[rb + ((cb + 1) & 127)];
  const ia = a0 * 16 + (a1 - a0) * fa;
  const ib = b0 * 16 + (b1 - b0) * fb;
  return (ia * 16 + (ib - ia) * fv) >> 8;
}

// how much of the night there is at a sun height mu (Q14): none above 0.12, all below -0.12, Q14
function nightOf(mu) {
  if (mu >= 2000) return 0;
  if (mu <= -2000) return 16384;
  return ((2000 - mu) * 4096 / 1000) | 0;
}

function shadeA(st, x, y) {
  const dx = x * 16 + 8 - st.axs;
  const dy = st.ays - (y * 16 + 8);
  const R = st.ars;
  const r2 = dx * dx + dy * dy;
  const Rh = R + 32;
  if (r2 >= Rh * Rh) {
    oC = 0;
    oR = 0;
    oG = 0;
    oB = 0;
    return;
  }
  const S = st.S;
  const nx = (dx * st.ainv) >> 6;
  const ny = (dy * st.ainv) >> 6;
  if (r2 >= R * R) {
    // beyond the edge: only the air, lit on the Sun's side and more so with the Sun behind
    const out = ((r2 - R * R) * st.ai2) >> 16;
    const o = out > 32 ? 32 : out;
    let lit = ((nx * S[0] + ny * S[1]) >> 14) + 5000;
    lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
    const fw = 256 + (S[2] < 0 ? (-S[2] * 3) >> 6 : 0);
    const h = (((HALO[o] * lit) >> 14) * fw) >> 8;
    // and on the night side the green airglow, a thin ring that keeps the dark half round
    const a = (HALO[o] * nightOf((nx * S[0] + ny * S[1]) >> 14)) >> 14;
    oC = 0;
    oR = ((h * 22) >> 8) + ((a * 11) >> 8);
    oG = ((h * 52) >> 8) + ((a * 46) >> 8);
    oB = ((h * 120) >> 8) + ((a * 26) >> 8);
    return;
  }
  let rr = (nx * nx + ny * ny) >> 16;
  if (rr > 4096) rr = 4096;
  const nz = NZ[rr];
  const mu0 = (nx * S[0] + ny * S[1] + nz * S[2]) >> 14;
  const DD = st.DD;
  const mp = ((nx * DD[0] + ny * DD[1] + nz * DD[2]) >> 14) + 2400;
  let r = 0;
  let g = 0;
  let b = 0;
  let sh = 256;
  if (mu0 > -1600 || (mp > 0 && st.epsA > 0)) {
  // where on the world: its latitude and longitude on its own turning axis
  const AX = st.AX;
  let sl = (nx * AX[0] + ny * AX[1] + nz * AX[2]) >> 14;
  sl = sl < -16384 ? -16384 : sl > 16384 ? 16384 : sl;
  const lv = LATT[(sl + 16384) >> 3];
  const B1 = st.B1;
  const B2 = st.B2;
  const ea = (nx * B1[0] + ny * B1[1] + nz * B1[2]) >> 14;
  const eb = (nx * B2[0] + ny * B2[1] + nz * B2[2]) >> 14;
  const lon = (atan16(eb, ea) - st.spin) & 65535;
  const u = lon >> 5;
  const c0 = cloudAt(0, st.O0, u, lv);
  const c1 = cloudAt(TW * TH, st.O1, u, lv);
  const cv = (c0 * st.w0 + c1 * (256 - st.w0)) >> 8;
  let op = ((cv - st.thr) * 9) >> 2;
  op = op < 0 ? 0 : op > 256 ? 256 : op;
  // albedo: dark blue sea under white cloud, Q12
  const aR = (24 * (256 - op) + 3600 * op) >> 8;
  const aG = (160 * (256 - op) + 3660 * op) >> 8;
  const aB = (780 * (256 - op) + 3760 * op) >> 8;
  const lum = (160 * (256 - op) + 3650 * op) >> 8;
  if (st.shA && mu0 > -1600) {
    // the desert world's shadow: is this point inside its cylinder?
    const B3 = st.B3;
    const A3 = st.A3;
    const R16 = st.ar16;
    const vx = A3[0] + ((R16 * nx) >> 14) - B3[0];
    const vy = A3[1] + ((R16 * ny) >> 14) - B3[1];
    const vz = A3[2] + ((R16 * nz) >> 14) - B3[2];
    const tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const rb = st.br16;
      const d = ((p2 - rb * rb) * ((65536 / (2 * rb)) | 0)) >> 16;
      let s = ((d + (PEN >> 1)) * 256) / PEN | 0;
      sh = s < 0 ? 0 : s > 256 ? 256 : s;
    }
  }
  if (mu0 > 0) {
    const L = (mu0 * sh) >> 8;
    r += (aR * L) >> 14;
    if (mu0 < 2400) {
      // the last of the day, sunlight reddened by the long path through the air
      const f = ((mu0 * 256) / 2400) | 0;
      g += (((aG * L) >> 14) * (176 + ((f * 80) >> 8))) >> 8;
      b += (((aB * L) >> 14) * (96 + ((f * 160) >> 8))) >> 8;
    } else {
      g += (aG * L) >> 14;
      b += (aB * L) >> 14;
    }
    // the glint of the Sun off open sea
    const HV = st.HV;
    const nh = (nx * HV[0] + ny * HV[1] + nz * HV[2]) >> 14;
    if (nh > 15800 && op < 256) {
      const gi = (nh - 15800) >> 2;
      const gl = (((GLT[gi > 146 ? 146 : gi] * (256 - op)) >> 8) * sh) >> 8;
      r += (gl * 3100) >> 12;
      g += (gl * 2900) >> 12;
      b += (gl * 2500) >> 12;
    }
  }
  if (mu0 > -1600 && mu0 < 1664) {
    // the line of sunsets, reddened light along the terminator
    const tw = (((TWL[(mu0 + 1600) >> 6] * lum) >> 8) * sh) >> 8;
    r += (tw * 24) >> 9;
    g += (tw * 9) >> 9;
    b += (tw * 4) >> 9;
  }
  // the desert world's light on this side: ashen on the clouds, and its face gold in the open sea
  if (mp > 0 && st.epsA > 0) {
    const e = (((st.epsA * (mp > 16384 ? 16384 : mp)) >> 14) * lum) >> 12;
    r += e;
    g += (e * 214) >> 8;
    b += (e * 160) >> 8;
    const HB = st.HB;
    const nb = (nx * HB[0] + ny * HB[1] + nz * HB[2]) >> 14;
    if (nb > 15400 && op < 256) {
      const gi = (nb - 15400) >> 3;
      const e2 = (((GLB[gi > 123 ? 123 : gi] * st.gA) >> 12) * (256 - op)) >> 8;
      r += e2;
      g += (e2 * 168) >> 8;
      b += (e2 * 72) >> 8;
    }
  }
  }
  // the air at the limb, on the lit side
  const rim = RIM[nz >> 7];
  if (rim > 0) {
    let lit = mu0 + 5000;
    lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
    const fw = 256 + (S[2] < 0 ? (-S[2] * 3) >> 6 : 0);
    const h = (((((rim * lit) >> 14) * fw) >> 8) * sh) >> 8;
    r += (h * 110) >> 8;
    g += (h * 260) >> 8;
    b += (h * 600) >> 8;
    const a = (rim * nightOf(mu0)) >> 14;
    r += (a * 50) >> 8;
    g += (a * 200) >> 8;
    b += (a * 110) >> 8;
  }
  // into the panel's brightness, and the edge's coverage
  let cov = 256;
  const inR = R - 16;
  if (r2 > inR * inR) {
    const d = ((R * R - r2) * st.ai2) >> 16;
    cov = (d + 8) * 16;
    cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
  }
  oC = cov;
  oR = (TONE[r > 4096 ? 4096 : r] * cov) >> 8;
  oG = (TONE[g > 4096 ? 4096 : g] * cov) >> 8;
  oB = (TONE[b > 4096 ? 4096 : b] * cov) >> 8;
}

function shadeB(st, x, y) {
  const dx = x * 16 + 8 - st.bxs;
  const dy = st.bys - (y * 16 + 8);
  const R = st.brs;
  const r2 = dx * dx + dy * dy;
  const Ro = R + 8;
  if (r2 >= Ro * Ro) {
    oC = 0;
    oR = 0;
    oG = 0;
    oB = 0;
    return;
  }
  const S = st.S;
  const nx = (dx * st.binv) >> 6;
  const ny = (dy * st.binv) >> 6;
  let rr = (nx * nx + ny * ny) >> 16;
  if (rr > 4096) rr = 4096;
  const nz = NZ[rr];
  const mu0 = (nx * S[0] + ny * S[1] + nz * S[2]) >> 14;
  const DD = st.DD;
  const mp = 2400 - ((nx * DD[0] + ny * DD[1] + nz * DD[2]) >> 14);
  let r = 0;
  let g = 0;
  let b = 0;
  if (mu0 > 0 || (mp > 0 && st.epsB > 0)) {
  const NN = st.NN;
  let sl = (nx * NN[0] + ny * NN[1] + nz * NN[2]) >> 14;
  sl = sl < -16384 ? -16384 : sl > 16384 ? 16384 : sl;
  const lv = LATT[(sl + 16384) >> 3];
  const U1 = st.U1;
  const U2 = st.U2;
  const ea = (nx * U1[0] + ny * U1[1]) >> 14;
  const eb = (nx * U2[0] + ny * U2[1] + nz * U2[2]) >> 14;
  const lon = (atan16(eb, ea) - st.phi + 32768) & 65535;
  // albedo index, bilinear
  const u = lon >> 5;
  const c0 = u >> 4;
  const fu = u & 15;
  const r0 = lv >> 8;
  const r1 = r0 + 1 < TH ? r0 + 1 : r0;
  const fv = (lv & 255) >> 4;
  const a0 = BTX[r0 * TW + c0];
  const a1 = BTX[r0 * TW + ((c0 + 1) & 127)];
  const b0 = BTX[r1 * TW + c0];
  const b1 = BTX[r1 * TW + ((c0 + 1) & 127)];
  const ia = a0 * 16 + (a1 - a0) * fu;
  const ib = b0 * 16 + (b1 - b0) * fu;
  let idx = (ia * 16 + (ib - ia) * fv) >> 8;
  if (st.dust > 0) {
    // dust lifted over the plains, a pale veil that rises first where the storm field is high
    let d = (DST[r0 * TW + c0] + st.dust * 2 - 300) * 2;
    d = d < 0 ? 0 : d > 250 ? 250 : d;
    idx += ((214 - idx) * d) >> 8;
  }
  const aR = BPR[idx];
  const aG = BPG[idx];
  const aB = BPB[idx];
  const lum = BPL[idx];
  let sh = 256;
  if (st.shB && mu0 > 0) {
    // the ocean world's shadow, copper inside where its air bends the Sun in
    const B3 = st.B3;
    const A3 = st.A3;
    const R16 = st.br16;
    const vx = B3[0] + ((R16 * nx) >> 14) - A3[0];
    const vy = B3[1] + ((R16 * ny) >> 14) - A3[1];
    const vz = B3[2] + ((R16 * nz) >> 14) - A3[2];
    const tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const ra = st.ar16;
      const d = ((p2 - ra * ra) * ((65536 / (2 * ra)) | 0)) >> 16;
      let s = ((d + (PEN >> 1)) * 256) / PEN | 0;
      sh = s < 0 ? 0 : s > 256 ? 256 : s;
    }
  }
  if (mu0 > 0) {
    const ls = LS[mu0 > 16384 ? 1024 : mu0 >> 4];
    const L = (ls * sh) >> 8;
    r += (aR * L) >> 14;
    g += (aG * L) >> 14;
    b += (aB * L) >> 14;
    if (sh < 256) {
      const cu = (((ls * (256 - sh)) >> 8) * lum) >> 14;
      r += (cu * 300) >> 10;
      g += (cu * 70) >> 10;
      b += (cu * 22) >> 10;
    }
  }
  // the ocean world's light on this side: pale blue
  if (mp > 0 && st.epsB > 0) {
    const e = (((st.epsB * (mp > 16384 ? 16384 : mp)) >> 14) * lum) >> 12;
    r += (e * 150) >> 8;
    g += (e * 200) >> 8;
    b += e;
  }
  }
  // its thin dusty air glows a faint red along the night limb
  {
    const a = (RIM[nz >> 7] * nightOf(mu0)) >> 14;
    r += (a * 210) >> 8;
    g += (a * 50) >> 8;
    b += (a * 34) >> 8;
  }
  let cov = 256;
  const inR = R - 16;
  if (r2 > inR * inR) {
    const d = ((R * R - r2) * st.bi2) >> 16;
    cov = (d + 8) * 16;
    cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
  }
  oC = cov;
  oR = (TONE[r > 4096 ? 4096 : r] * cov) >> 8;
  oG = (TONE[g > 4096 ? 4096 : g] * cov) >> 8;
  oB = (TONE[b > 4096 ? 4096 : b] * cov) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const aNear = st.A3[2] >= st.B3[2];
  // each world's box on the panel, the ocean world's with its air
  const ae = st.ars + 32;
  const ax0 = (st.axs - ae) >> 4;
  const ax1 = (st.axs + ae) >> 4;
  const ay0 = (st.ays - ae) >> 4;
  const ay1 = (st.ays + ae) >> 4;
  const be = st.brs + 8;
  const bx0 = (st.bxs - be) >> 4;
  const bx1 = (st.bxs + be) >> 4;
  const by0 = (st.bys - be) >> 4;
  const by1 = (st.bys + be) >> 4;
  const HOLD = st.HOLD;
  const full = st.full;
  for (let y = 0; y < H; y++) {
    const inA = y >= ay0 && y <= ay1;
    const inB = y >= by0 && y <= by1;
    let x0 = 64;
    let x1 = -1;
    if (inA) {
      x0 = ax0;
      x1 = ax1;
    }
    if (inB) {
      if (bx0 < x0) x0 = bx0;
      if (bx1 > x1) x1 = bx1;
    }
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let x = 0; x < W; x++) {
      const hi = (y * W + x) * 3;
      if (x < x0 || x > x1) {
        HOLD[hi] = 0;
        HOLD[hi + 1] = 0;
        HOLD[hi + 2] = 0;
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      if (!full && (x + 2 * y + st.par) % 3 !== 0) {
        display.setPixel(x, y, HOLD[hi], HOLD[hi + 1], HOLD[hi + 2]);
        continue;
      }
      let ar = 0;
      let ag = 0;
      let ab = 0;
      let ac = 0;
      let br = 0;
      let bg = 0;
      let bb = 0;
      let bc = 0;
      if (inA && x >= ax0 && x <= ax1) {
        shadeA(st, x, y);
        ar = oR;
        ag = oG;
        ab = oB;
        ac = oC;
      }
      if (inB && x >= bx0 && x <= bx1) {
        shadeB(st, x, y);
        br = oR;
        bg = oG;
        bb = oB;
        bc = oC;
      }
      let r;
      let g;
      let b;
      if (aNear) {
        r = ar + ((br * (256 - ac)) >> 8);
        g = ag + ((bg * (256 - ac)) >> 8);
        b = ab + ((bb * (256 - ac)) >> 8);
      } else {
        r = br + ((ar * (256 - bc)) >> 8);
        g = bg + ((ag * (256 - bc)) >> 8);
        b = bb + ((ab * (256 - bc)) >> 8);
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      HOLD[hi] = r;
      HOLD[hi + 1] = g;
      HOLD[hi + 2] = b;
      display.setPixel(x, y, r, g, b);
    }
  }
  st.full = false;
}
