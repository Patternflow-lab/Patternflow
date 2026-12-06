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
// @knobs Index=-1..1, Sun=0..4, Haze=-1..1, Pan=-1..1
//
// Knob 1: Index. How strongly the glass bends light. At the bottom the ball is a weak lens and the world inside is
//   only a little squeezed; in the middle it is glass; at the top it is a dense jewel that packs the whole sky
//   into its middle and throws the sun's spot closer in.
// Knob 2: Sun. How high the sun stands. Low, its spot lies far down the sand and the sky burns orange; high, the
//   spot comes in under the ball and the light is white and gold.
// Knob 3: Haze. How much is in the air. At the bottom the sky is clear and deep with a hard sun; at the top it is
//   milky and the clouds are many and the sun is a wide soft glare.
// Knob 4: Pan. Which way the camera turns. The sky behind the ball slides one way and the picture inside it the
//   other, and the sun's spot swings round the ball.

const W = 64;
const H = 128;
const R = 24; // the ball's radius in LEDs
const BX = 56; // the box a ball table covers
const SHORE = 58; // the first row of sand
const HZ = 46; // the row of the horizon
const DPL = 6; // BAM (4096 to a turn) a LED is across
const YG0 = 67; // the row the ball touches the sand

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
function vn2(xq, yq) {
  const xi = (xq >> 8) & 63, yi = (yq >> 8) & 63;
  const fx = xq & 255, fy = yq & 255;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (xi + 1) & 63, y1 = (yi + 1) & 63;
  const a = NZ[yi * 64 + xi], b = NZ[yi * 64 + x1], c = NZ[y1 * 64 + xi], d = NZ[y1 * 64 + x1];
  const t = a + (((b - a) * sx) >> 8), u = c + (((d - c) * sx) >> 8);
  return t + (((u - t) * sy) >> 8);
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
for (let i = 0; i < 200; i++) CPROF[i] = Math.floor(255 / (1 + Math.pow((i * 8) / 256, 1.5)) + 0.5);
for (let i = 0; i < 256; i++) {
  const w = Math.max(0, 1 - i / 256);
  SHPROF[i] = Math.floor(255 * w * w * (3 - 2 * w) + 0.5);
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
    frame: 0,
    ni: 23, se: 392, sa: -170, pan: 0, haze: 128, warm: 128, sunk: 255, ccov: 100,
    sunr: 255, sung: 240, sunb: 215,
    xc: 0, zc: 0, iap: 100, iab: 100, rq: [20, 20, 20], pk: [256, 256, 256], sine: 150,
    SKR: new Uint8Array(256 * 3),
    ENVB: new Uint8Array(64 * 64 * 3),
    BAK: new Uint8Array(18 * 34 * 3),
    o: new Int32Array(3),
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
  const iq = Math.floor((v0 + 1) * 128 + 0.5);
  const eq = Math.floor(v1 * 64 + 0.5);
  const hq = Math.floor((v2 + 1) * 128 + 0.5);
  const pq = Math.floor((v3 + 1) * 128 + 0.5);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.pa[0] = add(st.pa[0], 44);
  st.pa[1] = add(st.pa[1], 70);
  st.pa[2] = add(st.pa[2], 28);
  st.pa[3] = add(st.pa[3], 113);
  st.wnd = add(st.wnd, 5);
  st.frame++;

  st.ni = 3 + ((iq * 5) >> 5);
  // the sun: 14 to 55 degrees, drifting a degree or so
  const s2 = SIN[(st.pa[2] >>> 20) & 4095];
  st.se = 159 + ((eq * 467) >> 8) + ((s2 * 12) >> 14);
  st.haze = hq;
  st.warm = 255 - clampi(((st.se - 159) * 255) / 467 | 0, 0, 255);
  // camera pan, and the sun's azimuth in the camera's frame
  st.pan = (((pq - 128) * 400) >> 7) + ((SIN[(st.pa[3] >>> 20) & 4095] * 14) >> 14);
  const s0 = SIN[(st.pa[0] >>> 20) & 4095], s1 = SIN[(st.pa[1] >>> 20) & 4095];
  st.sa = -170 + ((s0 * 130) >> 14) + ((s1 * 60) >> 14) - st.pan;
  st.ccov = 70 + ((hq * 90) >> 8);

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
  st.iab = (65536 / ((cot >> 1) + R * 16 * 0.9)) | 0;
  for (let c = 0; c < 3; c++) {
    const fh = FH[clampi(st.ni + c - 1, 0, NI - 1)];
    let rh = ((Math.abs(isn - fh)) * 256 / fh) | 0; // Q8 of the spot's radius in balls
    if (rh < 24) rh = 24;
    st.rq[c] = (rh * R * 16) >> 8;
    st.pk[c] = clampi(((65536 * 20) / (rh * rh)) | 0, 40, 4000);
  }
  // cloud over the sun
  st.sunk = 255;
  st.init = true;
}

// the sky in one direction: az and el in BAM
function envAt(st, az, el, o) {
  const SKR = st.SKR;
  const hz = st.haze;
  let r, g, b;
  const da = ((az - st.sa + 2048) & 4095) - 2048;
  const dx = (da * COSB[el + 1024]) >> 14;
  if (el >= 0) {
    const k = el >> 2;
    r = SKR[k * 3]; g = SKR[k * 3 + 1]; b = SKR[k * 3 + 2];
    // cloud
    const wd = CBAND[k];
    let dens = 0;
    if (wd) {
      const azw = az + st.pan + (st.wnd >>> 20);
      const xq = (azw * 45) >> 5, yq = (el * 117) >> 5;
      const n1 = vn2(xq, yq), n2 = vn2(((xq * 2) + 5000) | 0, ((yq * 2) + 3000) | 0);
      const n = (n1 * 5 + n2 * 3) >> 3;
      dens = ((n - (176 - st.ccov)) * 7) >> 3;
      dens = clampi(dens, 0, 255);
      dens = (dens * wd) >> 8;
      if (dens > 0) {
        const dy0 = el - st.se;
        const d20 = dx * dx + dy0 * dy0;
        const halo0 = GHALO[d20 >> 11 > 255 ? 255 : d20 >> 11];
        const light = clampi(80 + ((halo0 * 150) >> 8) - (dens >> 2), 0, 255);
        const lr = 255, lg = 244 - ((st.warm * 44) >> 8), lb = 232 - ((st.warm * 100) >> 8);
        const sr = 120 + ((st.warm * 40) >> 8), sg = 128 - ((st.warm * 50) >> 8), sb = 160 - ((st.warm * 50) >> 8);
        const cr = sr + (((lr - sr) * light) >> 8), cg = sg + (((lg - sg) * light) >> 8), cb = sb + (((lb - sb) * light) >> 8);
        r += ((cr - r) * dens) >> 8; g += ((cg - g) * dens) >> 8; b += ((cb - b) * dens) >> 8;
      }
    }
    // the sun
    const dy = el - st.se;
    const d2 = dx * dx + dy * dy;
    const core = GCORE[(d2 >> 5) > 255 ? 255 : d2 >> 5];
    const halo = GHALO[(d2 >> 11) > 255 ? 255 : d2 >> 11];
    let glow = core + ((halo * (60 + (hz >> 1))) >> 8);
    glow = (glow * (255 - ((dens * 150) >> 8))) >> 8;
    r += (st.sunr * glow) >> 8; g += (st.sung * glow) >> 8; b += (st.sunb * glow) >> 8;
  } else if (el > -72) {
    // the sea: the horizon colour, then deeper, with the sun on it
    const k = (-el) >> 2; // 0..17
    const hr = st.SKR[0], hg = st.SKR[1], hb = st.SKR[2];
    r = hr + (((26 - hr) * k) / 18 | 0); g = hg + (((84 - hg) * k) / 18 | 0); b = hb + (((110 - hb) * k) / 18 | 0);
    const dy = el + st.se;
    const d2 = dx * dx + dy * dy * 3;
    const halo = GHALO[(d2 >> 10) > 255 ? 255 : d2 >> 10];
    const gl = (halo * 190) >> 8;
    r += (st.sunr * gl) >> 8; g += (st.sung * gl) >> 8; b += (st.sunb * gl) >> 8;
    const hs = hsh(az >> 3, (el >> 2) + (st.frame >> 2));
    if (hs > 230 && gl > 30) {
      const sp = ((hs - 230) * gl) >> 4;
      r += sp; g += sp; b += sp;
    }
  } else {
    // the sand beyond
    r = 150; g = 120; b = 86;
    const dy = el + st.se;
    const d2 = dx * dx + dy * dy;
    const halo = GHALO[(d2 >> 12) > 255 ? 255 : d2 >> 12];
    r += (st.sunr * halo) >> 9; g += (st.sung * halo) >> 9; b += (st.sunb * halo) >> 9;
  }
  o[0] = r > 255 ? 255 : r; o[1] = g > 255 ? 255 : g; o[2] = b > 255 ? 255 : b;
}
let o = null;

// ---------------------------------------------------------------- draw
export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  o = st.o;
  const ENVB = st.ENVB, BAK = st.BAK;
  // the picture of the sky that fills the ball
  for (let k = 0; k < 4096; k++) {
    if (REL[k] === 32767) continue;
    envAt(st, RAZ[k] + st.pan, REL[k], o);
    ENVB[k * 3] = o[0]; ENVB[k * 3 + 1] = o[1]; ENVB[k * 3 + 2] = o[2];
  }
  // and the blurred sky outside it, one sample to every 4 x 4 LEDs
  for (let j = 0; j < 34; j++) {
    for (let i = 0; i < 18; i++) {
      const xs = i * 4 - 2, ys = j * 4 - 2;
      const az = (xs - 31.5) * DPL | 0;
      const el = ((HZ - ys - 0.5) * DPL) | 0;
      envAt(st, az + st.pan, clampi(el, -1000, 1000), o);
      const k = (j * 18 + i) * 3;
      BAK[k] = o[0]; BAK[k + 1] = o[1]; BAK[k + 2] = o[2];
    }
  }
  const ni = st.ni;
  const ndr = (ni - 1) * 64, ndg = ni * 64, ndb = (ni + 1) * 64;
  const ca = SIN[(st.sa + 1024) & 4095], sa = SIN[st.sa & 4095];
  const shR = 0;
  for (let y = 0; y < H; y++) {
    const by = y >> 2, fy = (y & 3) * 4 + 2 >> 0;
    for (let x = 0; x < W; x++) {
      // the sky or sand behind
      let cr, cg, cb;
      if (y < SHORE) {
        const bx = (x + 2) >> 2, fx = ((x + 2) & 3) * 4;
        const jy = (y + 2) >> 2, fyy = ((y + 2) & 3) * 4;
        const k00 = (jy * 18 + bx) * 3, k10 = k00 + 3, k01 = k00 + 18 * 3, k11 = k01 + 3;
        for (let c = 0; c < 3; c++) {
          const t = BAK[k00 + c] * (16 - fx) + BAK[k10 + c] * fx;
          const u = BAK[k01 + c] * (16 - fx) + BAK[k11 + c] * fx;
          const v = (t * (16 - fyy) + u * fyy) >> 8;
          if (c === 0) cr = v; else if (c === 1) cg = v; else cb = v;
        }
      } else {
        // sand
        const gx = x * 16 + 8 - 512;
        const gz = (((y * 16 + 8 - YG0 * 16) * 914) >> 8);
        const gr = hsh(x, y);
        const gm = (gr >> 3) - 16;
        // the ball's shadow, a long ellipse that lies away from the sun, and a dark patch where it touches
        let dX = gx - (st.xc >> 1), dZ = gz - (st.zc >> 1);
        let xi = (dX * ca + dZ * sa) >> 14;
        let eta = (-dX * sa + dZ * ca) >> 14;
        let q = ((((xi * st.iap) >> 8) * ((xi * st.iap) >> 8)) + (((eta * st.iab) >> 8) * ((eta * st.iab) >> 8))) >> 8;
        let shd = SHPROF[q > 255 ? 255 : q];
        dX = gx; dZ = gz;
        q = ((dX * dX + dZ * dZ) / 160) >> 0;
        q = (q * 256) >> 8;
        const cst = SHPROF[q > 255 ? 255 : q];
        shd = shd + (((255 - shd) * cst) >> 8);
        // the light the sand has: the sky's cool light everywhere, the sun's warm light outside the shadow
        const sunl = (st.sunk * (256 - ((shd * 156) >> 8))) >> 8; // 0..256
        let lr = 70 + ((st.sunr * sunl * 184) >> 16), lg = 82 + ((st.sung * sunl * 184) >> 16), lb = 108 + ((st.sunb * sunl * 184) >> 16);
        lr = ((208 + gm) * lr) >> 8; lg = ((178 + gm) * lg) >> 8; lb = ((138 + gm) * lb) >> 8;
        // the spot
        let sr = 0, sg = 0, sb = 0;
        for (let c = 0; c < 3; c++) {
          const dXc = gx - st.xc, dZc = gz - st.zc;
          const xc2 = (dXc * ca + dZc * sa) >> 14;
          const eta2 = (-dXc * sa + dZc * ca) >> 14;
          const rq = st.rq[c];
          const ir = (65536 / rq) | 0;
          const qx = (xc2 * ir) >> 8;
          const qy = (((eta2 * ir) >> 8) * st.sine) >> 8;
          let q2 = (qx * qx + qy * qy) >> 8;
          q2 = q2 > 1599 ? 1599 : q2;
          const val = (st.pk[c] * CPROF[q2 >> 3]) >> 8;
          if (c === 0) sr = val; else if (c === 1) sg = val; else sb = val;
        }
        cr = TONE[clampi(lr + ((sr * st.sunr * st.sunk) >> 16), 0, 1023)];
        cg = TONE[clampi(lg + ((sg * st.sung * st.sunk) >> 16), 0, 1023)];
        cb = TONE[clampi(lb + ((sb * st.sunb * st.sunk) >> 16), 0, 1023)];
      }
      // the ball
      const bi = x - 4, bj = y - 16;
      if (bi >= 0 && bi < BX && bj >= 0 && bj < BX) {
        const k = bj * BX + bi;
        const cov = BCOV[k];
        if (cov) {
          const ri = BRI[k], cax = BCA[k], sax = BSA[k];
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
          br = (br * VIG[ri]) >> 8; bg = (bg * VIG[ri]) >> 8; bb = (bb * VIG[ri]) >> 8;
          const rg = RIMG[ri];
          br += (rg * 90) >> 8; bg += (rg * 80) >> 8; bb += (rg * 70) >> 8;
          br = br > 255 ? 255 : br; bg = bg > 255 ? 255 : bg; bb = bb > 255 ? 255 : bb;
          cr = cr + (((br - cr) * cov) >> 8);
          cg = cg + (((bg - cg) * cov) >> 8);
          cb = cb + (((bb - cb) * cov) >> 8);
        }
      }
      display.setPixel(x, y, clampi(cr, 0, 255), clampi(cg, 0, 255), clampi(cb, 0, 255));
    }
  }
}
