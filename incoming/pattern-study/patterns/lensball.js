// ===== Patternflow pattern =====
// Title:   Lensball
// Family:  lensball
// Idea:    A clear glass ball stands on pale sand in front of a low afternoon sun, and the whole sky behind it, sun and clouds and sea, hangs upside down and squeezed inside it, with colour fringes at the edges, while the sun's light is gathered by the glass into a small hot gold spot on the sand in front of it and that spot slides across the sand as the sun wanders and the clouds pass over it.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the lensball of landscape photography, a glass sphere that shows the whole world behind it inverted in a wide fisheye; refraction through a sphere, the total deviation 2(i - t) of a ray that enters at incidence i and refracts to t (Snell, 1621, from memory); the paraxial focal length of a ball lens n R / (2 (n - 1)) and the burning glass that lights a fire at the spot where the sun is in focus; dispersion that gives red a longer focus than blue; the picture original, pattern round 362
// Round:   364
// ===============================
// @matrix 64x128
// @knobs Sun=-1..1, Haze=0..4, Pan=-1..1, Index=-1..1
//
// Knob 1: Sun. How high the sun stands. Low, the sky burns orange, the shadow lies long across the sand and the
//   spot is far off or gone; high, the light is white and gold, the shadow draws in under the ball and the spot
//   comes close.
// Knob 2: Haze. How much is in the air. At the bottom the sky is clear and deep, with a hard sun and no cloud to
//   throw shade on the sand; at the top it is milky, the cloud is thick and the sun is a wide soft glare.
// Knob 3: Pan. Which way the camera goes round the ball. The sky behind it slides one way and the picture inside it
//   the other, the cloud shade slides over the sand, and the sun's spot swings round the ball.
// Knob 4: Index. How strongly the glass bends light. At the bottom the ball is a weak lens and the world inside it
//   is only a little squeezed; in the middle it is glass; at the top it is a dense jewel that packs the whole sky
//   into its middle and throws the sun's spot closer in.

const W = 64;
const H = 128;
const R = 26; // the ball's radius in LEDs
const BX = 56; // the box a ball table covers
const SHORE = 58; // the first row of sand
const HZ = 46; // the row of the horizon
const DPL = 6; // BAM (4096 to a turn) a LED is across
const YG0 = 69; // the row the ball touches the sand

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}
const COSB = new Int16Array(2049); // cos of elevation, -1024..1024
for (let e = -1024; e <= 1024; e++) COSB[e + 1024] = SIN[(e + 1024) & 4095];

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

const NZ = new Uint8Array(64 * 64);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) NZ[y * 64 + x] = hsh(x * 7 + 3, y * 13 + 5);

// value noise, 64 x 64 lattice that wraps, one lattice step is 256
function vn2(xq, yq, xm) {
  const xi = (xq >> 8) & xm, yi = (yq >> 8) & 63;
  const fx = xq & 255, fy = yq & 255;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (xi + 1) & xm, y1 = (yi + 1) & 63;
  const a = NZ[yi * 64 + xi], b = NZ[yi * 64 + x1], c = NZ[y1 * 64 + xi], d = NZ[y1 * 64 + x1];
  const t = a + (((b - a) * sx) >> 8), u = c + (((d - c) * sx) >> 8);
  return t + (((u - t) * sy) >> 8);
}

// low headlands on the horizon: a height in BAM for every 4 BAM of azimuth, none where the shore is open sea
function vn1(i, sh, seed) {
  const m = (1024 >> sh) - 1;
  const ci = i >> sh, f = (i & ((1 << sh) - 1)) << (8 - sh);
  const a = hsh(ci & m, seed), b = hsh((ci + 1) & m, seed);
  const sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}
const LAND = new Int16Array(1024);
for (let k = 0; k < 1024; k++) {
  // low hills, then a headland in one cell of 32 in two
  const n = (vn1(k, 6, 11) * 3 + vn1(k, 4, 23)) >> 2;
  let h = n > 150 ? (((n - 150) * 5) >> 3) + 2 : -100;
  const c = k >> 5, f = k & 31;
  const sv = hsh(c, 41);
  if (sv > 150) {
    const w = 7 + (sv & 7);
    const d = Math.abs(f - 16 - (((sv >> 3) & 7) - 4));
    if (d < w) {
      const th = 34 + ((sv - 150) * 3 >> 2);
      const top = th - Math.floor((d * d * th) / (w * w));
      if (top > h) h = top;
    }
  }
  // a range of mountains behind the camera's right hand, out of sight until the camera goes round
  if (k > 110 && k < 270) {
    const t = 70 - Math.abs(k - 190);
    if (t > 0) {
      const m = 14 + (((vn1(k, 3, 57) + vn1(k, 2, 71)) * t) >> 8);
      if (m > h) h = m;
    }
  }
  LAND[k] = h;
}
// how much of the sky's glow is left at an angle from the sun, by |da| / 8 BAM
const AZG = new Uint8Array(257);
for (let i = 0; i < 257; i++) {
  const t = i / 256;
  AZG[i] = Math.floor(255 / (1 + Math.pow(t * 4.5, 2)) + 0.5);
}

// what is in the ball's box: coverage, radius step, and the direction out from the centre, per LED
const BCOV = new Uint8Array(BX * BX), BRI = new Uint8Array(BX * BX);
const BCA = new Int8Array(BX * BX), BSA = new Int8Array(BX * BX);
for (let j = 0; j < BX; j++) {
  for (let i = 0; i < BX; i++) {
    const ox = i - 27.5, oy = j - 27.5;
    const r = Math.sqrt(ox * ox + oy * oy);
    const k = j * BX + i;
    const cov = r < R - 0.5 ? 1 : r > R + 0.5 ? 0 : R + 0.5 - r;
    BCOV[k] = Math.floor(cov * 255 + 0.5);
    const rr = r / R > 1 ? 1 : r / R;
    BRI[k] = Math.floor(rr * 63 + 0.5);
    if (r > 0) {
      BCA[k] = Math.floor((ox / r) * 127 + 0.5);
      BSA[k] = Math.floor((oy / r) * 127 + 0.5);
    }
  }
}

// how far a ray that goes straight in at radius ri / 63 comes out turned, by index of glass, in 1/16 of a
// pixel of the 64 x 64 picture of the sky that covers 130 degrees from the middle to the edge
const NI = 50; // index 1.04 + 0.02 ni
const DTAB = new Uint16Array(NI * 64);
for (let ni = 0; ni < NI; ni++) {
  const n = 1.04 + 0.02 * ni;
  for (let ri = 0; ri < 64; ri++) {
    const r = ri / 63;
    const d = 2 * (Math.asin(r) - Math.asin(r / n));
    DTAB[ni * 64 + ri] = Math.floor((d / (130 * Math.PI / 180)) * 32 * 16 + 0.5);
  }
}

// the sky behind the ball, one direction for every pixel of the picture that fills the ball (BAM)
const RAZ = new Int16Array(4096), REL = new Int16Array(4096);
for (let j = 0; j < 64; j++) {
  for (let i = 0; i < 64; i++) {
    const px = i - 31.5, py = 31.5 - j;
    const rp = Math.sqrt(px * px + py * py);
    const k = j * 64 + i;
    if (rp > 33.5) {
      REL[k] = 32767;
      continue;
    }
    const rho = (rp / 32) * (130 * Math.PI / 180);
    const s = rp > 0 ? Math.sin(rho) / rp : 0;
    const dx = px * s, dy = py * s, dz = Math.cos(rho);
    RAZ[k] = Math.floor((Math.atan2(dx, dz) * 4096) / (2 * Math.PI) + 0.5);
    REL[k] = Math.floor((Math.asin(dy > 1 ? 1 : dy < -1 ? -1 : dy) * 4096) / (2 * Math.PI) + 0.5);
  }
}

// light by distance from the sun
const GCORE = new Uint8Array(256), GHALO = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  GCORE[i] = Math.floor(255 / (1 + Math.pow(t * 5, 3)) + 0.5);
  GHALO[i] = Math.floor(255 / (1 + Math.pow(t * 90, 1.25)) + 0.5);
}
// a band of cloud by elevation index (el / 4): none under the horizon, most between 8 and 35 degrees
const CBAND = new Uint8Array(256);
for (let k = 0; k < 256; k++) {
  const e = (k * 4 * 360) / 4096;
  const up = e < 3 ? 0 : e < 12 ? (e - 3) / 9 : 1;
  const dn = e < 38 ? 1 : e < 70 ? 1 - (e - 38) / 32 : 0;
  CBAND[k] = Math.floor(255 * up * dn + 0.5);
}
// tone curve for the sand, so a light too bright for the panel goes to gold and white instead of clipping
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor(255 * (1 - Math.exp(-i / 190)) + 0.5);
// the spot's profile by (distance / radius) squared, Q8 / 8, and the shadow's: dark in the middle, clear at the edge
const CPROF = new Uint8Array(200), SHPROF = new Uint8Array(256);
for (let i = 0; i < 200; i++) {
  const tp = 1 - i / 200;
  CPROF[i] = Math.floor((255 / (1 + Math.pow((i * 8) / 256, 1.5))) * tp * tp + 0.5);
}
for (let i = 0; i < 256; i++) {
  const w = Math.max(0, 1 - i / 256);
  SHPROF[i] = Math.floor(255 * w * w * (3 - 2 * w) + 0.5);
}
// where the spot's profile has gone to zero: a LED farther than this from it, across, takes nothing from it
let IZ = 200;
while (IZ > 0 && CPROF[IZ - 1] === 0) IZ--;
let QCUTX = 1;
while (((QCUTX * QCUTX) >> 8) < IZ * 8) QCUTX++;
// the sand's columns: where each LED lies across, squared, and the ripple that does not move
const GX2 = new Int32Array(W), RC = new Int16Array(W);
for (let x = 0; x < W; x++) {
  const gx = x * 16 - 504;
  GX2[x] = gx * gx;
  RC[x] = (SIN[(gx * 5) & 4095] >> 7) + hsh(x >> 3, 7) * 5;
}
// rim: how much the front of the glass shows its surroundings, by radius step
const VIG = new Uint8Array(64), RIMG = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const r = i / 63;
  VIG[i] = Math.floor(255 - 105 * Math.pow(r, 4) + 0.5);
  RIMG[i] = Math.floor(255 * Math.pow(Math.max(0, (r - 0.84) / 0.16), 2) + 0.5);
}
// the sun's place on the sand by elevation index (e / 4 BAM)
const COTR = new Int32Array(257); // R / tan e, Q4 LEDs
const ISIN = new Int32Array(257); // 1 / sin e, Q8
for (let k = 1; k < 257; k++) {
  const e = ((k * 4 + 2) * 2 * Math.PI) / 4096;
  COTR[k] = Math.min(4000, Math.floor((R / Math.tan(e)) * 16 + 0.5));
  ISIN[k] = Math.min(4000, Math.floor((256 / Math.sin(e)) + 0.5));
}
COTR[0] = 4000;
ISIN[0] = 4000;
const FH = new Int32Array(NI); // focal length of a ball lens in radii, Q8
for (let ni = 0; ni < NI; ni++) {
  const n = 1.04 + 0.02 * ni;
  FH[ni] = Math.floor((n / (2 * (n - 1))) * 256 + 0.5);
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    pa: new Uint32Array([0x21000000, 0x9a000000, 0x55000000, 0xc0000000]),
    wnd: 0,
    wnd2: 0,
    frame: 0,
    ni: 23, se: 392, sa: -170, wsa: -170, pan: 0, haze: 128, warm: 128, sunk: 255, sunk2: 255, hk: 256, shk: 190, dsp: 1, cthr: 140,
    irq: [1000, 1000, 1000],
    sunr: 255, sung: 240, sunb: 215,
    xc: 0, zc: 0, iap: 100, iab: 100, rq: [20, 20, 20], pk: [256, 256, 256], sine: 150,
    SKR: new Uint8Array(256 * 3),
    ENVB: new Uint8Array(64 * 64 * 3),
    BAK: new Uint8Array(18 * 34 * 3),
    o: new Int32Array(3),
    FM: new Int16Array(64),
    SHD: new Uint16Array(18 * 19),
    FB: new Uint8Array(W * H * 3),
    RV: new Int32Array(18),
    RV3: new Int32Array(54),
    primed: false,
  };
}

export function setup(params) {
  params.st = newState();
}

function buildSky(st) {
  const w = st.warm, h = st.haze; // 0..255
  const mix = (a, b, t) => a + (((b - a) * t) >> 8);
  // horizon, middle and top colours
  let hr = mix(255, 255, w), hg = mix(214, 128, w), hb = mix(150, 58, w);
  let zr = mix(14, 40, w), zg = mix(52, 38, w), zb = mix(140, 112, w);
  hr = mix(hr, 255, h >> 1); hg = mix(hg, 226, h >> 1); hb = mix(hb, 196, h >> 1);
  zr = mix(zr, 110, h >> 1); zg = mix(zg, 140, h >> 1); zb = mix(zb, 190, h >> 1);
  const SKR = st.SKR;
  for (let k = 0; k < 256; k++) {
    // 0 at the horizon, the blue coming in fast
    const u = 255 - k;
    const e = 255 - ((((u * u) >> 8) * u) >> 8);
    SKR[k * 3] = mix(hr, zr, e);
    SKR[k * 3 + 1] = mix(hg, zg, e);
    SKR[k * 3 + 2] = mix(hb, zb, e);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const eq = Math.floor((v0 + 1) * 128 + 0.5);
  const hq = Math.floor(v1 * 64 + 0.5);
  const pq = Math.floor((v2 + 1) * 128 + 0.5);
  const iq = Math.floor((v3 + 1) * 128 + 0.5);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.pa[0] = add(st.pa[0], 71);
  st.pa[1] = add(st.pa[1], 113);
  st.pa[2] = add(st.pa[2], 60);
  st.pa[3] = add(st.pa[3], 113);
  st.wnd = add(st.wnd, 14);
  st.wnd2 = add(st.wnd2, 24);
  st.frame++;

  st.ni = 3 + ((iq * 5) >> 5);
  // the sun: 14 to 55 degrees, drifting a degree or so
  const s2 = SIN[(st.pa[2] >>> 20) & 4095];
  st.se = 60 + ((eq * 620) >> 8) + ((s2 * 8) >> 14);
  st.haze = hq;
  st.warm = 255 - clampi(((st.se - 60) * 255) / 500 | 0, 0, 255);
  // camera pan, and the sun's azimuth in the camera's frame
  st.pan = (((pq - 128) * 900) >> 7) + ((SIN[(st.pa[3] >>> 20) & 4095] * 14) >> 14);
  const s0 = SIN[(st.pa[0] >>> 20) & 4095], s1 = SIN[(st.pa[1] >>> 20) & 4095];
  st.wsa = -50 + ((s0 * 90) >> 14) + ((s1 * 45) >> 14);
  st.sa = st.wsa - st.pan;
  st.cthr = 195 - ((hq * 130) >> 8);

  buildSky(st);
  // the sun's colour
  st.sunr = 255; st.sung = 246 - ((st.warm * 70) >> 8); st.sunb = 228 - ((st.warm * 130) >> 8);

  // where the glass puts the sun's light on the sand
  const k = clampi(st.se >> 2, 0, 256);
  const cot = COTR[k], isn = ISIN[k];
  const ca = SIN[(st.sa + 1024) & 4095], sa = SIN[st.sa & 4095];
  st.xc = (-(cot * sa)) >> 14; // Q4
  st.zc = (cot * ca) >> 14;
  st.sine = (256 * 256) / isn | 0;
  st.iap = (65536 / (R * 16 * 0.95)) | 0;
  st.iab = (655360 / ((cot >> 1) * 10 + R * 16 * 11 / 2)) | 0;
  for (let c = 0; c < 3; c++) {
    const fh = FH[clampi(st.ni + (c - 1) * st.dsp, 0, NI - 1)];
    let rh = ((Math.abs(isn - fh)) * 256 / fh) | 0; // Q8 of the spot's radius in balls
    if (rh < 24) rh = 24;
    st.rq[c] = (rh * R * 16) >> 8;
    st.irq[c] = (65536 / st.rq[c]) | 0;
    st.pk[c] = clampi(((65536 * 20) / (rh * rh)) | 0, 40, 4000);
  }
  // the sun's strength on the sand falls in haze and under cloud, and it follows that a second late
  const dsun = cloudDens(st, st.wsa, st.se);
  st.dsp = 1 + (st.ni >> 4);
  st.hk = 256 - ((hq * 120) >> 8);
  st.shk = clampi(st.ni * 8 - 20, 0, 150);
  const want = (((255 - ((hq * 150) >> 8)) * (255 - ((dsun * 90) >> 8))) >> 8);
  st.sunk += (want - st.sunk) >> 3;
  st.sunk2 = 255 - ((255 - st.sunk) >> 3);
  st.init = true;
}

// cloud in one direction, 0..255: az is the world's, el in BAM
function cloudDens(st, az, el) {
  if (el < 12) return 0;
  const k = el >> 2;
  const wd = CBAND[k > 255 ? 255 : k];
  if (!wd) return 0;
  const xq = (az + (st.wnd >>> 20)) * 2, yq = (el * 117) >> 5;
  const x2 = (az + (st.wnd2 >>> 20)) * 4, y2 = ((el * 234) >> 5) + 3000;
  const n1 = vn2(xq, yq, 31), n2 = vn2(x2 + 5000, y2, 63);
  const n = (n1 * 5 + n2 * 3) >> 3;
  let dens = (n - st.cthr) * 6;
  dens = dens < 0 ? 0 : dens > 255 ? 255 : dens;
  return (dens * wd) >> 8;
}

// the sky in one direction: az and el in BAM, az the world's
function envAt(st, az, el, o) {
  const SKR = st.SKR;
  const hz = st.haze;
  let r, g, b;
  const da = ((az - st.wsa + 2048) & 4095) - 2048;
  const dx = (da * COSB[el + 1024]) >> 14;
  // the sky is brighter and warmer on the sun's side, and bluer and darker away from it
  const aw = AZG[(da < 0 ? -da : da) >> 3];
  const gm = 256 - (((255 - aw) * (100 + ((st.warm * 3) >> 2)) * (256 - (hz >> 1))) >> 16);
  const gb = gm + ((256 - gm) >> 1);
  if (el >= 0) {
    const k = el >> 2;
    r = (SKR[k * 3] * gm) >> 8; g = (SKR[k * 3 + 1] * gm) >> 8; b = (SKR[k * 3 + 2] * gb) >> 8;
    const land = LAND[(az >> 2) & 1023];
    const dens = cloudDens(st, az, el);
    if (dens > 0) {
      const dy0 = el - st.se;
      const d20 = dx * dx + dy0 * dy0;
      const halo0 = GHALO[d20 >> 11 > 255 ? 255 : d20 >> 11];
      const light = clampi(70 + ((halo0 * 170) >> 8) - (dens >> 2), 0, 255);
      const lr = 255, lg = 244 - ((st.warm * 44) >> 8), lb = 232 - ((st.warm * 100) >> 8);
      const sr = 66 + ((st.warm * 60) >> 8) + ((hz * 80) >> 8), sg = 70 - ((st.warm * 40) >> 8) + ((hz * 70) >> 8), sb = 104 - ((st.warm * 40) >> 8) + ((hz * 50) >> 8);
      const cr = sr + (((lr - sr) * light) >> 8), cg = sg + (((lg - sg) * light) >> 8), cb = sb + (((lb - sb) * light) >> 8);
      r += ((cr - r) * dens) >> 8; g += ((cg - g) * dens) >> 8; b += ((cb - b) * dens) >> 8;
    }
    // the sun
    const dy = el - st.se;
    const d2 = dx * dx + dy * dy;
    const core = GCORE[(d2 >> 5) > 255 ? 255 : d2 >> 5];
    const halo = GHALO[(d2 >> 11) > 255 ? 255 : d2 >> 11];
    let glow = core + ((halo * (60 + (hz >> 1))) >> 8);
    glow = (glow * (255 - ((dens * 150) >> 8))) >> 8;
    r += (st.sunr * glow) >> 8; g += (st.sung * glow) >> 8; b += (st.sunb * glow) >> 8;
    if (el < land) {
      // a headland against the glow, dark, a little lighter in haze
      const t = 70 + (hz >> 2);
      r = 40 + (((r - 40) * t) >> 8); g = 30 + (((g - 30) * t) >> 8); b = 50 + (((b - 50) * t) >> 8);
    }
  } else if (el > -72) {
    const land = LAND[(az >> 2) & 1023];
    if (el < land) {
      const hr = (SKR[0] * gm) >> 8, hg = (SKR[1] * gm) >> 8, hb = (SKR[2] * gb) >> 8;
      const t = 70 + (hz >> 2);
      r = 40 + (((hr - 40) * t) >> 8); g = 30 + (((hg - 30) * t) >> 8); b = 50 + (((hb - 50) * t) >> 8);
    } else {
      // the sea: the horizon colour, going to a deep colour of the zenith's, with the sun on it
      const k = (-el) >> 2; // 0..17
      const hr = (SKR[0] * gm) >> 8, hg = (SKR[1] * gm) >> 8, hb = (SKR[2] * gb) >> 8;
      const dr = (SKR[765] * 140) >> 8, dg = (SKR[766] * 140) >> 8, db = (SKR[767] * 140) >> 8;
      r = hr + (((dr - hr) * k) / 14 | 0); g = hg + (((dg - hg) * k) / 14 | 0); b = hb + (((db - hb) * k) / 14 | 0);
      if (k > 14) { r = dr; g = dg; b = db; }
      const dy = el + st.se;
      const d2 = dx * dx + dy * dy * 3;
      const halo = GHALO[(d2 >> 10) > 255 ? 255 : d2 >> 10];
      const gl = (((halo * 190) >> 8) * st.sunk) >> 8;
      r += (st.sunr * gl) >> 8; g += (st.sung * gl) >> 8; b += (st.sunb * gl) >> 8;
      const hs = hsh(az >> 3, (el >> 2) + (st.frame >> 3));
      if (hs > 230 && gl > 30) {
        const sp = ((hs - 230) * gl) >> 4;
        r += sp; g += sp; b += sp;
      }
    }
  } else {
    // the sand beyond, lighter toward the horizon, with the sun on it
    const dp = (-el - 72) >> 3; // 0..
    const dd = dp > 100 ? 100 : dp;
    r = 214 - dd; g = 172 - dd; b = 128 - ((dd * 3) >> 2);
    const dy = el + st.se;
    const d2 = dx * dx + dy * dy;
    const halo = GHALO[(d2 >> 12) > 255 ? 255 : d2 >> 12];
    r += (st.sunr * halo) >> 9; g += (st.sung * halo) >> 9; b += (st.sunb * halo) >> 9;
    const rp = SIN[((el * 5) + hsh(az >> 4, 3) * 3) & 4095] >> 11;
    r += rp; g += rp; b += rp;
  }
  o[0] = r > 255 ? 255 : r < 0 ? 0 : r; o[1] = g > 255 ? 255 : g < 0 ? 0 : g; o[2] = b > 255 ? 255 : b < 0 ? 0 : b;
}
let o = null;

// ---------------------------------------------------------------- draw
// A frame refreshes a quarter of the picture: the rows whose number matches the frame's, mod 4 (an eighth of the
// sky picture inside the ball). The panel gets the whole of it every frame from a copy kept here, and the first
// frame draws every row.
export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  o = st.o;
  const ENVB = st.ENVB, BAK = st.BAK, SHD = st.SHD, FB = st.FB, RV = st.RV, RV3 = st.RV3, FM = st.FM;
  const phase = st.frame & 3, all = !st.primed;
  // the picture of the sky that fills the ball
  for (let j = 0; j < 64; j++) {
    if (!all && (j & 7) !== (st.frame & 7)) continue;
    for (let i = 0; i < 64; i++) {
      const k = j * 64 + i;
      if (REL[k] === 32767) continue;
      envAt(st, RAZ[k] + st.pan, REL[k], o);
      ENVB[k * 3] = o[0]; ENVB[k * 3 + 1] = o[1]; ENVB[k * 3 + 2] = o[2];
    }
  }
  // and the blurred sky outside it, one sample to every 4 x 4 LEDs
  for (let j = 0; j < 34; j++) {
    if (!all && (j & 3) !== phase) continue;
    for (let i = 0; i < 18; i++) {
      const xs = i * 4 - 2, ys = j * 4 - 2;
      const az = (xs * 2 - 63) * 3;
      const el = (2 * (HZ - ys) - 1) * 3;
      envAt(st, az + st.pan, clampi(el, -1000, 1000), o);
      const k = (j * 18 + i) * 3;
      BAK[k] = o[0]; BAK[k + 1] = o[1]; BAK[k + 2] = o[2];
    }
  }
  // cloud shadows drifting over the sand, one sample to every 4 x 4 LEDs
  const wb = (st.wnd >>> 20) * 3 >> 1;
  const dep = 110 + ((255 - st.haze) >> 1);
  const cpn = SIN[(st.pan + 1024) & 4095], spn = SIN[st.pan & 4095];
  for (let j = 0; j < 19; j++) {
    if (!all && (j & 3) !== phase) continue;
    const ys = SHORE + j * 4 - 2;
    const gzq = ((ys * 16 + 8 - YG0 * 16) * 914) >> 8;
    for (let i = 0; i < 18; i++) {
      const gx0 = (i * 4 - 2) * 16 + 8 - 512;
      const gxq = (gx0 * cpn + gzq * spn) >> 14, gz2 = (-gx0 * spn + gzq * cpn) >> 14;
      const xq = ((gxq * 6) >> 4) + wb, yq = ((gz2 * 4) >> 4) + 7000;
      const n = (vn2(xq, yq, 63) * 6 + vn2(xq * 2 + 4000, yq * 2 + 900, 63) * 2) >> 3;
      let sh = (n - st.cthr + 8) * 5;
      sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
      SHD[j * 18 + i] = 256 - ((sh * dep) >> 8);
    }
  }
  // the sand is brighter on the sun's side
  for (let x = 0; x < W; x++) {
    const az = (((x * 2 - 63) * DPL) >> 1) + st.pan;
    const da = ((az - st.wsa + 2048) & 4095) - 2048;
    const aw = AZG[(da < 0 ? -da : da) >> 3];
    FM[x] = 256 - (((255 - aw) * (110 + ((st.warm * 3) >> 2)) * (256 - (st.haze >> 1))) >> 16);
  }
  const ni = st.ni;
  const trr = 300 - (ni - 3) * 3, tbb = trr - ((ni - 3) >> 1), tgg = trr - ((ni - 3) >> 2);
  const ndr = (ni - st.dsp) * 64, ndg = ni * 64, ndb = (ni + st.dsp) * 64;
  const ca = SIN[(st.sa + 1024) & 4095], sn = SIN[st.sa & 4095];
  const irmin = Math.min(st.irq[0], st.irq[1], st.irq[2]);
  const skh = (st.sunk2 * st.hk) >> 8;
  const X0 = -504 - (st.xc >> 1), Xc0 = -504 - st.xc;
  const sunr = st.sunr, sung = st.sung, sunb = st.sunb;
  for (let y = 0; y < H; y++) {
    if (!all && (y & 3) !== phase) continue;
    let gz = 0, rb = 0, gz2 = 0, xiq = 0, etaq = 0, xc2q = 0, eta2q = 0;
    if (y < SHORE) {
      const jy = (y + 2) >> 2, fyy = ((y + 2) & 3) * 4;
      for (let i = 0; i < 54; i++) RV3[i] = BAK[jy * 54 + i] * (16 - fyy) + BAK[jy * 54 + 54 + i] * fyy;
    } else {
      gz = ((y * 16 + 8 - YG0 * 16) * 914) >> 8;
      rb = gz * 12;
      gz2 = gz * gz;
      const dZ = gz - (st.zc >> 1), dZc = gz - st.zc;
      xiq = X0 * ca + dZ * sn;
      etaq = -X0 * sn + dZ * ca;
      xc2q = Xc0 * ca + dZc * sn;
      eta2q = -Xc0 * sn + dZc * ca;
      const sj = (y - SHORE + 2) >> 2, sfy = ((y - SHORE + 2) & 3) * 4;
      for (let i = 0; i < 18; i++) RV[i] = SHD[sj * 18 + i] * (16 - sfy) + SHD[sj * 18 + 18 + i] * sfy;
    }
    const bj = y - 16;
    for (let x = 0; x < W; x++) {
      let cov = 0, kb = 0;
      if (bj >= 0 && bj < BX) {
        const bi = x - 4;
        if (bi >= 0 && bi < BX) {
          kb = bj * BX + bi;
          cov = BCOV[kb];
        }
      }
      let cr = 0, cg = 0, cb = 0;
      if (cov < 255) {
        if (y < SHORE) {
          const bx = (x + 2) >> 2, fx = ((x + 2) & 3) * 4;
          const k0 = bx * 3;
          cr = ((16 - fx) * RV3[k0] + fx * RV3[k0 + 3]) >> 8;
          cg = ((16 - fx) * RV3[k0 + 1] + fx * RV3[k0 + 4]) >> 8;
          cb = ((16 - fx) * RV3[k0 + 2] + fx * RV3[k0 + 5]) >> 8;
        } else {
          // sand
          const gr = NZ[(y & 63) * 64 + x];
          const rip = SIN[(rb + RC[x]) & 4095] >> 10; // -16..16
          const gm = (gr >> 4) - 8 + rip;
          // the ball's shadow, a long ellipse that lies away from the sun, and a dark patch where it touches
          const xa = ((xiq >> 14) * st.iap) >> 8, ea = ((etaq >> 14) * st.iab) >> 8;
          xiq += 16 * ca; etaq -= 16 * sn;
          const q = (xa * xa + ea * ea) >> 8;
          let shd = SHPROF[q > 255 ? 255 : q];
          const d2 = GX2[x] + gz2;
          if (d2 < 40800) {
            const cst = SHPROF[(d2 / 160) | 0];
            shd = shd + (((255 - shd) * cst) >> 8);
          }
          // the light the sand has: the sky's cool light everywhere, the sun's warm light outside the shadow
          const sx = (x + 2) >> 2, sfx = ((x + 2) & 3) * 4;
          const sv = ((16 - sfx) * RV[sx] + sfx * RV[sx + 1]) >> 8;
          let sunl = (((skh * (256 - ((shd * st.shk) >> 8))) >> 8) * st.sine) >> 8;
          sunl = (sunl * sv) >> 8;
          let lr = 96 + ((sunr * sunl * 300) >> 16), lg = 104 + ((sung * sunl * 300) >> 16), lb = 128 + ((sunb * sunl * 300) >> 16);
          const fm = FM[x];
          lr = (((224 + gm) * lr) >> 8) * fm >> 8; lg = (((184 + gm) * lg) >> 8) * fm >> 8; lb = (((132 + gm) * lb) >> 8) * fm >> 8;
          // the spot
          const xc2 = xc2q >> 14;
          const eta2 = eta2q >> 14;
          xc2q += 16 * ca; eta2q -= 16 * sn;
          let sr = 0, sg = 0, sb = 0;
          if (((xc2 < 0 ? -xc2 : xc2) * irmin >> 8) < QCUTX) {
            for (let c = 0; c < 3; c++) {
              const ir = st.irq[c];
              const qx = (xc2 * ir) >> 8;
              const qy = (((eta2 * ir) >> 8) * st.sine) >> 8;
              let q2 = (qx * qx + qy * qy) >> 8;
              q2 = q2 > 1599 ? 1599 : q2;
              const val = (st.pk[c] * CPROF[q2 >> 3]) >> 8;
              if (c === 0) sr = val; else if (c === 1) sg = val; else sb = val;
            }
          }
          cr = TONE[clampi(lr + ((sr * sunr * st.sunk) >> 16), 0, 1023)];
          cg = TONE[clampi(lg + ((sg * sung * st.sunk) >> 16), 0, 1023)];
          cb = TONE[clampi(lb + ((sb * sunb * st.sunk) >> 16), 0, 1023)];
        }
      }
      if (cov) {
        const ri = BRI[kb], cax = BCA[kb], sax = BSA[kb];
        let br = 0, bg = 0, bb = 0;
        for (let c = 0; c < 3; c++) {
          const dq = DTAB[(c === 0 ? ndr : c === 1 ? ndg : ndb) + ri];
          const u = 504 - ((cax * dq) >> 7), v = 504 - ((sax * dq) >> 7);
          const i0 = clampi(u >> 4, 0, 62), j0 = clampi(v >> 4, 0, 62);
          const fx = u & 15, fy2 = v & 15;
          const k0 = (j0 * 64 + i0) * 3 + c;
          const a = ENVB[k0], bq = ENVB[k0 + 3], cq = ENVB[k0 + 192], dq2 = ENVB[k0 + 195];
          const t = a * (16 - fx) + bq * fx, u2 = cq * (16 - fx) + dq2 * fx;
          const val = (t * (16 - fy2) + u2 * fy2) >> 8;
          if (c === 0) br = val; else if (c === 1) bg = val; else bb = val;
        }
        br = (br * VIG[ri] * trr) >> 16; bg = (bg * VIG[ri] * tgg) >> 16; bb = (bb * VIG[ri] * tbb) >> 16;
        const rg = RIMG[ri];
        br += (rg * 90) >> 8; bg += (rg * 80) >> 8; bb += (rg * 70) >> 8;
        {
          // a soft window glint high on the left of the glass
          const gdx = (x - 4) * 2 - 42 + (st.pan >> 6), gdy = bj * 2 - 38;
          const gq = (gdx * gdx * 2 + gdy * gdy * 3) >> 3;
          if (gq < 255) {
            const gl = (((255 - gq) * (255 - gq)) >> 9);
            br += (gl * 230) >> 8; bg += (gl * 235) >> 8; bb += (gl * 255) >> 8;
          }
        }
        br = br > 255 ? 255 : br; bg = bg > 255 ? 255 : bg; bb = bb > 255 ? 255 : bb;
        if (cov === 255) {
          cr = br; cg = bg; cb = bb;
        } else {
          cr = cr + (((br - cr) * cov) >> 8);
          cg = cg + (((bg - cg) * cov) >> 8);
          cb = cb + (((bb - cb) * cov) >> 8);
        }
      }
      const f = (y * W + x) * 3;
      FB[f] = clampi(cr, 0, 255); FB[f + 1] = clampi(cg, 0, 255); FB[f + 2] = clampi(cb, 0, 255);
    }
  }
  st.primed = true;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = (y * W + x) * 3;
    display.setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
  }
}
