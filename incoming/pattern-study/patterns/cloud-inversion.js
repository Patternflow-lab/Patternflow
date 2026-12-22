// ===== Patternflow pattern =====
// Title:   Cloud Inversion
// Family:  inversion
// Idea:    A sea of cloud rises and falls among the valleys at dawn, ridge after ridge fading from dark navy to pale blue behind it, and its top, held down by a warm layer above, spills through the saddles and rolls into billows where it shears against the clear air.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 350 (a temperature-inversion valley fog; no named technique)
// Round:   350
// ===============================
// @matrix 64x128
// @knobs Inversion=0..1, Billow=0..4, Ridges=2..6, Spill=0..1
//
// Knob 1: Inversion. How high the fog stands against each ridge's own relief: a fifth of it at 0, the opening, and four fifths at 1. Low, the fog lies in the valley floors and most peaks stand clear; turned up it floods the saddles one after another, so each peak becomes an island, until only the tallest summits show.
// Knob 2: Billow. The rolling waves on the fog top, 0 to 4, opening at 2. At 0 the top is a smooth satin line. Turned up it grows crests with a steep face, each with a bright lip and a dark pocket under it, and stacked rolls that run down into the fog; at 4 the crests stand up to 2 LED above their troughs on the far fog and up to 8 on the near fog.
// Knob 3: Ridges. How many ridges stand one behind another, 2 to 6 in whole steps, opening at 2. Each has its own skyline and its own fog. Two give a pale far ridge, a wide sea of fog and a dark near ridge; six give a deeper, hazier landscape of narrow fog bands.
// Knob 4: Spill. Fog from behind a ridge pouring over its crest and down its near face, 0 to 1, opening at 0.06. At 0 there is none; at the opening a few short veils hang from the lowest saddles; at 1 long bright streamers hang from most crests.
//
// The sky takes the top 40 rows: indigo, blue, pale blue and peach at the horizon, the whole gradient rising and sinking by up to 7 rows on a clock of 159 s. Two thin stratus streaks and a faint cirrus drift across it. The sun, a disc about 8 LED across in a soft halo, sits near row 38 and wanders sideways on clocks of 130 and 226 s and a little up and down on one of 187 s, behind the far ridges, so a summit can hide half of it.
//
// Each ridge is a skyline of five sines of unrelated wavelengths, stretched to the ridge's full relief and kept as a per-column table that is built again whenever Ridges changes. Ridges are painted from the far one, pale blue, to the near one, dark navy that stays readable, with a gold rim and a warm tint where a slope faces the sun and a blue-grey shade where it does not.
//
// Every ridge has a fog line per column: the Inversion share of the ridge's relief, a slow breathing on clocks of 41, 67 and 97 s (a different phase for each ridge) and a drifting noise along the line. Under the line the fog hides the ground; where the line stands above the crest the column is flooded and the fog top is the layer's top. The fog is pink-white and gold toward the sun and blue-grey away from it, hazier for the far ridges, and streaked by a noise that is long across and thin down.
//
// Billows are a wave with a slow rise, a steep face and a flat trough, running to the right along each fog line, faster for the near ridges (1.7 LED a second for the far one, 5.2 for the near). The wavelength, 14 LED far and 24 near, wanders along the line and the height swells and dies on a second noise.
//
// Spill is a tongue of the fog behind a ridge, hanging from a crest that stands above its own fog line. Its length follows the height of the crest over the fog, the lowest saddles get the longest, a noise cuts it into fingers, and it grows and shrinks on clocks of 56 and 33 s with a phase for each ridge.
//
// Nothing builds up: every clock is a 32-bit microsecond count, so a knob acts on the next frame, and the clocks (34 to 390 s) are unrelated, so the picture comes back only by chance. The device twin, cloud-inversion.h, draws the same frames: every table is built with integer arithmetic (a sine from Bhaskara's rational formula, hashed value noise), so a .h compiled where this runs matches it LED for LED.

const W = 64;
const H = 128;
const NMAX = 6;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // t 0..256 to 0..256

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(1024); // Q14, 1024 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
const isqrt = (n) => {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};

function hsh(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

// two smooth looping noises of 256 steps, values -128..127, lattice cells of 16 and 32 steps
const NOIA = new Int16Array(256);
const NOIB = new Int16Array(256);
function lattice(out, cell, seed) {
  const nc = 256 / cell;
  for (let i = 0; i < 256; i++) {
    const c = (i / cell) | 0;
    const f = (((i % cell) * 256) / cell) | 0;
    const a = hsh(c, seed, 1);
    const b = hsh((c + 1) % nc, seed, 1);
    out[i] = a + (((b - a) * smooth(f)) >> 8) - 128;
  }
}
lattice(NOIA, 16, 11);
lattice(NOIB, 32, 23);

// fog streaks: a 64 by 32 tile of value noise, long across and thin down (cells 32x4 and 16x2)
const TEXF = new Uint8Array(64 * 32);
function octave(x, y, cw, ch, o) {
  const nx = 64 / cw, ny = 32 / ch;
  const ix = (x / cw) | 0, iy = (y / ch) | 0;
  const fx = (((x % cw) * 256) / cw) | 0, fy = (((y % ch) * 256) / ch) | 0;
  const sx = smooth(fx), sy = smooth(fy);
  const v00 = hsh(ix, iy, o), v10 = hsh((ix + 1) % nx, iy, o), v01 = hsh(ix, (iy + 1) % ny, o), v11 = hsh((ix + 1) % nx, (iy + 1) % ny, o);
  const top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}
for (let y = 0; y < 32; y++)
  for (let x = 0; x < 64; x++) TEXF[y * 64 + x] = clampi((octave(x, y, 32, 4, 5) * 120 + octave(x, y, 16, 2, 6) * 70 + octave(x, y, 64, 8, 7) * 66) >> 8, 0, 255);

// a billow by phase (1024 steps): fog top height -256..256 (a slow rise, a steep face, a flat trough),
// the bright lip along the crest and the dark pocket under the face, both 0..255
const BILL = new Int16Array(1024);
const LIPW = new Uint8Array(1024);
const CAVD = new Uint8Array(1024);
for (let p = 0; p < 1024; p++) {
  let v;
  if (p < 660) v = -256 + ((512 * smooth(((p * 256) / 660) | 0)) >> 8);
  else if (p < 720) v = 256;
  else if (p < 830) v = 256 - ((512 * smooth((((p - 720) * 256) / 110) | 0)) >> 8);
  else v = -256;
  BILL[p] = v;
  const dl = Math.abs(p - 680);
  LIPW[p] = dl < 140 ? (255 * smooth((((140 - dl) * 256) / 140) | 0)) >> 8 : 0;
  let c = 0;
  if (p >= 650 && p < 740) c = smooth((((p - 650) * 256) / 90) | 0);
  else if (p >= 740 && p < 960) c = smooth((((960 - p) * 256) / 220) | 0);
  CAVD[p] = c > 255 ? 255 : c;
}

// profiles by row below the fog top (0..31) and across a tongue (0..255)
const DEPB = new Int16Array(64); // the fog is brightest at its top and darkens with depth
const LIPR = new Uint8Array(32); // the lip: the top two rows
const CAVR = new Uint8Array(32); // the pocket: rows 2 to 6
const ROLR = new Uint8Array(64); // the slanted bands fade over forty rows
for (let d = 0; d < 64; d++) ROLR[d] = d < 60 ? (255 * smooth((((60 - d) * 256) / 60) | 0)) >> 8 : 0;
for (let d = 0; d < 64; d++) DEPB[d] = (d < 9 ? (22 * smooth((((9 - d) * 256) / 9) | 0)) >> 8 : 0) - ((Math.min(d, 40) * 12) / 40 | 0);
for (let d = 0; d < 32; d++) {
  LIPR[d] = d < 2 ? (d === 0 ? 255 : 150) : d === 2 ? 50 : 0;
  CAVR[d] = d < 2 ? 0 : d < 7 ? (255 * smooth((((7 - d) * 256) / 5) | 0)) >> 8 : 0;
}
const SUNP = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  SUNP[i] = (255 * smooth(256 - i)) >> 8;
}
// thin cirrus over the whole sky, strongest in its middle rows
const CIR = new Uint8Array(48);
for (let y = 0; y < 48; y++) {
  let v = 255;
  if (y < 3) v = 0;
  else if (y < 12) v = smooth((((y - 2) * 256) / 10) | 0);
  else if (y > 34) v = y < 46 ? smooth((((46 - y) * 256) / 12) | 0) : 0;
  CIR[y] = v > 255 ? 255 : v;
}
const MISTW = new Uint8Array(16); // how far the fog's light reaches up the ground, by rows above the line
for (let k = 0; k < 16; k++) MISTW[k] = (140 * smooth((((16 - k) * 256) / 16) | 0)) >> 8;
// one roll, nine rows: a bright lip, a dark underside, and the way back to the body
const PROL = [16, 6, -14, -36, -48, -42, -32, -12, 4];
const ROLA = [3, 3, 3, 3, 2, 2, 2, 1];
const RIMW = [118, 64, 26];

// the sun: a disc and its glow by squared distance in half steps
const GLOW = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const r = isqrt(i * 2 * 256); // distance in 16ths of a LED
  let g = 0;
  const core = 68, edge = 92; // disc radius 4.25 LED, soft to 5.75
  if (r < core) g = 255;
  else if (r < edge) g = 255 - ((255 - 150) * (((r - core) * 256) / (edge - core) | 0) >> 8);
  else {
    const s = clampi(256 - ((((r - edge) * 256) / (360 - edge)) | 0), 0, 256);
    g = (150 * ((s * s) >> 8)) >> 8;
  }
  GLOW[i] = clampi(g, 0, 255);
}

// colour ramps from keyframes [index, r, g, b]
function ramp(out, off, n, keys) {
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < keys.length - 2 && i >= keys[k + 1][0]) k++;
    const a = keys[k], b = keys[k + 1];
    const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
    for (let c = 0; c < 3; c++) out[(off + i) * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
  }
}
const lerpi = (a, b, t) => a + (((b - a) * t) >> 8);

const SKYC = new Uint8Array(H * 3); // sky by row
ramp(SKYC, 0, H, [[0, 14, 16, 64], [9, 28, 40, 112], [19, 80, 122, 192], [29, 168, 192, 228], [36, 250, 194, 170], [46, 255, 170, 134], [127, 255, 150, 120]]);

// ridge skylines: five sines each, wavelengths in LED and phases in table steps
const LAM = [[61, 37, 23, 13, 7], [53, 41, 19, 11, 6], [67, 31, 25, 14, 8], [47, 35, 21, 12, 7], [59, 29, 17, 10, 6], [71, 43, 27, 15, 8]];
const PHS = [[120, 700, 330, 910, 300], [480, 90, 640, 250, 610], [800, 400, 150, 560, 40], [300, 950, 770, 20, 770], [610, 210, 880, 440, 150], [70, 520, 960, 690, 880]];
const AMP = [100, 62, 40, 26, 16];
// billow wavelength in table steps a LED (Q4), height in rows (Q8), roll rate, by ridge
const BKS = [1170, 1030, 920, 820, 740, 680];
const BAMP = [448, 560, 700, 840, 1000, 1160];
const BRATE = [520, 603, 686, 769, 852, 935];

// ---------------------------------------------------------------- state
function newState() {
  return {
    n: 0,
    lvl: 52, bq: 128, spq: 15,
    foot: new Int32Array(NMAX), range: new Int32Array(NMAX), tmix: new Int32Array(NMAX),
    cq: new Int32Array(NMAX * W),
    pot: new Int32Array(NMAX * W),
    terr: new Uint8Array(NMAX * 8 * 32 * 3),
    fogp: new Uint8Array(NMAX * 64 * 3),
    mist: new Uint8Array(NMAX * 3),
    c41: 0x1d000000, c67: 0x62000000, c97: 0x8b000000,
    cSX: 0x2c000000, cSX2: 0xb3000000, cSY: 0x70000000, cWm: 0x41000000, cSL: 0x55000000,
    cDw: 0x0c000000, cS1: 0x20000000, cS2: 0x91000000, cT1: 0x3a000000, cT2: 0xc4000000,
    sA: 0x12000000, sB: 0x68000000, sT: 0x7e000000,
    cb: new Uint32Array(NMAX).map((_, i) => (0x1f3a5b79 * (i + 1)) >>> 0),
  };
}

// the ridges, their colours and their saddles, for n ridges
function rebuild(st, n) {
  st.n = n;
  const hn = new Int32Array(W);
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? ((i * 256) / (n - 1)) | 0 : 0;
    st.tmix[i] = t;
    st.foot[i] = 70 + (((134 - 70) * t) >> 8);
    st.range[i] = ((34 + ((52 * t) >> 8)) * (256 - 22 * (n - 2))) >> 8;
    // skyline: four sines stretched to the full height, then peaked a little
    let lo = 1 << 30, hi = -(1 << 30);
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = 0; k < 5; k++) {
        const step = ((1024 * 256) / LAM[i][k]) | 0;
        s += AMP[k] * SIN[(((x * step) >> 8) + PHS[i][k]) & 1023];
      }
      hn[x] = s;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    const span = hi - lo || 1;
    for (let x = 0; x < W; x++) {
      const h0 = (((hn[x] - lo) * 255) / span) | 0;
      const hs = h0 + ((h0 * (255 - h0)) >> 10);
      st.cq[i * W + x] = st.foot[i] * 256 - hs * st.range[i];
    }
    // how readily fog spills at each column: most where the skyline is low, a little on the summits
    const cq = st.cq, o = i * W;
    let cmin = 1 << 30, cmax = -(1 << 30);
    for (let x = 0; x < W; x++) {
      if (cq[o + x] < cmin) cmin = cq[o + x];
      if (cq[o + x] > cmax) cmax = cq[o + x];
    }
    for (let x = 0; x < W; x++) st.pot[o + x] = 150 + ((106 * smooth((((cq[o + x] - cmin) * 256) / (cmax - cmin || 1)) | 0)) >> 8);

    // ground colours: pale blue haze far away, dark navy near, a warm tint and a rim where a slope faces the sun
    const HAZE = [150, 172, 212], NAVY = [20, 28, 68], WARM = [255, 176, 120], RIMW0 = [255, 210, 146], RIMC = [110, 134, 190];
    const kw = 70 - ((30 * t) >> 8);
    const tt = (t * (96 + (t >> 1))) >> 8; // the middle ridges stay paler than a straight blend
    for (let L = 0; L < 8; L++)
      for (let d = 0; d < 32; d++) {
        const idx = ((i * 8 + L) * 32 + d) * 3;
        for (let c = 0; c < 3; c++) {
          let v = lerpi(HAZE[c], NAVY[c], tt);
          v += (((WARM[c] - v) * L * kw) >> 11);
          if (d < 3) {
            const rim = lerpi(RIMC[c], RIMW0[c], (L * 256) / 7 | 0);
            v += ((rim - v) * (RIMW[d] * (96 + L * 20) >> 8)) >> 8;
          }
          st.terr[idx + c] = clampi(v, 0, 255);
        }
      }
    // fog colour by light 0..63, hazier for the far ridges
    const off = i * 64;
    ramp(st.fogp, off, 64, [[0, 12, 16, 52], [8, 34, 42, 92], [16, 76, 82, 142], [26, 150, 148, 190], [40, 232, 190, 206], [50, 255, 224, 216], [58, 255, 238, 224], [63, 255, 246, 208]]);
    const hz = 72 - ((72 * t) >> 8);
    const HZC = [208, 204, 228];
    for (let k = 0; k < 64; k++)
      for (let c = 0; c < 3; c++) st.fogp[(off + k) * 3 + c] = lerpi(st.fogp[(off + k) * 3 + c], HZC[c], hz);
    for (let c = 0; c < 3; c++) st.mist[i * 3 + c] = st.fogp[(off + 26) * 3 + c];
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 2, 0.06];
  const v0 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < 2 ? 2 : kv[2] > 6 ? 6 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.lvl = Math.floor(52 + v0 * 148 + 0.5);
  st.bq = Math.floor((v1 * 256) / 4 + 0.5);
  st.spq = Math.floor(v3 * 256 + 0.5);
  const n = Math.floor(v2 + 0.5);
  if (n !== st.n) rebuild(st, n);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.c41 = add(st.c41, 105);
  st.c67 = add(st.c67, 64);
  st.c97 = add(st.c97, 44);
  st.cSX = add(st.cSX, 33);
  st.cSX2 = add(st.cSX2, 19);
  st.cSY = add(st.cSY, 23);
  st.cWm = add(st.cWm, 34);
  st.cSL = add(st.cSL, 15);
  st.cDw = add(st.cDw, 27);
  st.cS1 = add(st.cS1, 11);
  st.cS2 = add(st.cS2, 17);
  st.cT1 = add(st.cT1, 77);
  st.cT2 = add(st.cT2, 129);
  st.sA = add(st.sA, 40);
  st.sB = add(st.sB, 60);
  st.sT = add(st.sT, 52);
  for (let i = 0; i < NMAX; i++) st.cb[i] = add(st.cb[i], BRATE[i]);
}

// ---------------------------------------------------------------- draw
const TOP = new Int32Array(NMAX * W); // each ridge's top at each column, Q8 rows: the crest, or the fog line where that is higher
const FOGQ = new Int32Array(NMAX * W); // the fog line, Q8 rows
const PHI = new Int32Array(NMAX * W); // billow phase
const BS = new Int32Array(NMAX * W); // billow strength 0..256
const LT = new Int32Array(NMAX * W); // how much a slope faces the sun, 0..7
const TL = new Int32Array(NMAX * W); // spill tongue length, Q8 rows
const LITF = new Int32Array(W);
const TMP = new Int32Array(W);

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const bq = st.bq, spq = st.spq;
  const sps = isqrt(spq * 256); // fingers grow with the square root, so the opening 0.06 already shows some

  // ---- the light
  const sunX = 32 + ((13 * SIN[st.cSX >>> 22]) >> 14) + ((5 * SIN[st.cSX2 >>> 22]) >> 14);
  const sunY = 38 + ((3 * SIN[st.cSY >>> 22]) >> 14);
  const warm = 170 + ((60 * SIN[st.cWm >>> 22]) >> 14);
  const slI = st.cSL >>> 22;
  const dsh = (7 * SIN[st.cDw >>> 22]) >> 14; // the dawn colours rise and sink a little
  for (let x = 0; x < W; x++) {
    const dx = Math.abs(x - sunX);
    const a = dx * 5 > 255 ? 255 : dx * 5;
    LITF[x] = clampi(((SUNP[a] * warm) >> 8) + ((SIN[(x * 13 + slI) & 1023] * 36) >> 14), 0, 255);
  }

  // ---- stratus: two thin streaks in the sky
  const s1x = 32 + ((30 * SIN[st.cS1 >>> 22]) >> 14), s2x = 32 - ((26 * SIN[((st.cS2 >>> 22) + 200) & 1023]) >> 14);
  const s1y = 10 + ((2 * SIN[st.cS2 >>> 22]) >> 14), s2y = 20 + ((2 * SIN[((st.cS1 >>> 22) + 500) & 1023]) >> 14);

  // ---- per ridge, per column: the fog line, billow, light and spill
  const sA = st.sA >>> 24, sB = st.sB >>> 24, sT = st.sT >>> 24;
  const c1 = st.cT1 >>> 22, c2 = st.cT2 >>> 22;
  for (let i = 0; i < n; i++) {
    const o = i * W;
    const foot = st.foot[i], range = st.range[i];
    const b1 = SIN[((st.c41 >>> 22) + 90 * i) & 1023];
    const b2 = SIN[((st.c67 >>> 22) + 210 * i + 300) & 1023];
    const b3 = SIN[((st.c97 >>> 22) + 130 * i + 600) & 1023];
    const lvB = st.lvl + ((b1 * 14) >> 14) + ((b2 * 11) >> 14) + ((b3 * 9) >> 14);
    const ampQ = (BAMP[i] * bq) >> 8;
    const cb = st.cb[i] >>> 22;
    const ks = BKS[i];
    for (let x = 0; x < W; x++) {
      const nz = NOIA[(x + sA + i * 53) & 255];
      const lv = clampi(lvB + ((nz * 18) >> 7), 8, 244);
      const phi = ((((x * ks) >> 4) - cb + ((NOIB[(x * 2 + sB + i * 40) & 255] * 96) >> 7)) & 1023);
      const env = 200 + ((NOIB[(x * 2 + 100 - sB + i * 17) & 255] * 56) >> 7);
      const bs = (bq * env) >> 8;
      const bo = (((BILL[phi] * ampQ) >> 8) * env) >> 8;
      const fq = foot * 256 - lv * range - bo;
      FOGQ[o + x] = fq;
      PHI[o + x] = phi;
      BS[o + x] = bs;
      const cq = st.cq[o + x];
      TOP[o + x] = fq < cq ? fq : cq;
    }
    // ground facing the sun
    for (let x = 0; x < W; x++) {
      const xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      let s = (st.cq[o + xb] - st.cq[o + xa]) >> 8;
      if (x >= sunX) s = -s;
      LT[o + x] = 3 + ((s * 3) >> 2);
    }
    for (let x = 0; x < W; x++) {
      const xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      TMP[x] = clampi((LT[o + xa] + 2 * LT[o + x] + LT[o + xb] + 2) >> 2, 0, 7);
    }
    for (let x = 0; x < W; x++) LT[o + x] = TMP[x];
    // spill: streamers hang from the crest down toward the fog, longest where the skyline is low,
    // cut into fingers and patches by noise
    if (spq > 0) {
      const gl = 200 + ((SIN[(c1 + 170 * i) & 1023] * 40) >> 14) + ((SIN[(c2 + 90 * i + 200) & 1023] * 24) >> 14);
      for (let x = 0; x < W; x++) {
        const avail = FOGQ[o + x] - st.cq[o + x];
        if (avail <= 0) {
          TL[o + x] = 0;
          continue;
        }
        const fv = NOIB[(x * 9 + sT + i * 29) & 255] + 128;
        const fing = clampi(((fv * 3) >> 1) - 10, 0, 256);
        const act = 160 + (NOIA[(x * 3 + sT + i * 61) & 255] >> 1);
        const len = ((avail * 6) * sps) >> 8;
        TL[o + x] = (((((((len * st.pot[o + x]) >> 8) * fing) >> 8) * act) >> 8) * gl) >> 8;
      }
    } else for (let x = 0; x < W; x++) TL[o + x] = 0;
  }

  // ---- the LEDs
  const cirX = ((st.sB >>> 22) * 3) >> 5;
  const sxo = [];
  for (let i = 0; i < n; i++) sxo.push((((st.sB >>> 22) * (2 + i)) >> 5) + i * 19);
  for (let y = 0; y < H; y++) {
    const yq = y * 256;
    const yc = yq + 128;
    for (let x = 0; x < W; x++) {
      let ar = 0, ag = 0, ab = 0, wleft = 256;
      for (let i = n - 1; i >= 0; i--) {
        const o = i * W + x;
        const tq = TOP[o];
        let cov = yq + 256 - tq;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const fq = FOGQ[o], cq = st.cq[o];
        let r, g, b;
        const inFog = fq <= cq || yq >= fq; // fully fog on this row
        if (inFog) {
          const d = yc - fq;
          const dr = d < 0 ? 0 : (d >> 8) > 31 ? 31 : d >> 8;
          let sh = 21 + ((LITF[x] * 22) >> 8) + DEPB[d < 0 ? 0 : (d >> 8) > 63 ? 63 : d >> 8];
          const d6 = d < 0 ? 0 : (d >> 8) > 63 ? 63 : d >> 8;
          let ty = d6 + i * 7, ts = 4;
          if (bq > 0) {
            // the streaks ride the billows: wavy under the crests, and they sharpen as Billow rises
            const ph = PHI[o], bs = BS[o];
            const rr = ROLR[d6];
            const w = (BILL[ph] * rr) >> 8;
            ty += (w * ((bs * 6) >> 8)) >> 8;
            ts = 4 + ((bs * 26) >> 8);
            // stacked rolls: every nine rows a bright lip over a dark underside, each roll's edge following the wave;
            // they end sixty rows down, the lip after three rows and the pocket after seven
            if (rr) {
              const kb = (d6 * 57) >> 9;
              const disp = (BILL[(ph + kb * 150) & 1023] * ((bs * ROLA[kb]) >> 8)) >> 8;
              sh += (PROL[(d6 + disp + 27) % 9] * ((bs * rr) >> 8)) >> 8;
            }
            if (dr < 3) sh += (LIPW[ph] * LIPR[dr] >> 8) * bs >> 10;
            if (dr < 7) sh -= (CAVD[ph] * CAVR[dr] >> 8) * bs >> 10;
          }
          const tex = TEXF[((x + sxo[i]) & 63) + ((ty & 31) << 6)];
          sh += ((tex - 128) * ts) >> 7;
          sh = sh < 0 ? 0 : sh > 63 ? 63 : sh;
          const k = (i * 64 + sh) * 3;
          r = st.fogp[k]; g = st.fogp[k + 1]; b = st.fogp[k + 2];
        } else {
          // ground above the fog line
          let dq = (yc - cq) >> 8;
          dq = dq < 0 ? 0 : dq > 31 ? 31 : dq;
          const k = ((i * 8 + LT[o]) * 32 + dq) * 3;
          r = st.terr[k]; g = st.terr[k + 1]; b = st.terr[k + 2];
          const above = (fq - yc) >> 8;
          if (above < 16) {
            const w = MISTW[above < 0 ? 0 : above];
            r += ((st.mist[i * 3] - r) * w) >> 8;
            g += ((st.mist[i * 3 + 1] - g) * w) >> 8;
            b += ((st.mist[i * 3 + 2] - b) * w) >> 8;
          }
          // a spill tongue hanging from the crest
          const tl = TL[o];
          if (tl > 0) {
            const e = yc - cq;
            const a = e < 0 ? 0 : (((tl - e) * 21) >> 8);
            if (a > 0) {
              const aa = a > 255 ? 255 : a;
              const fo = i > 0 ? i - 1 : 0;
              // brightest at the crest, streaked down its length
              let sh = 44 + ((LITF[x] * 10) >> 8) - (e >> 9);
              sh += (NOIB[(x * 9 + sT + i * 29 + (e >> 11)) & 255] * 22) >> 7;
              sh = sh < 0 ? 0 : sh > 63 ? 63 : sh;
              const kk = (fo * 64 + sh) * 3;
              const aw = (aa * 236) >> 8;
              r += ((st.fogp[kk] - r) * aw) >> 8;
              g += ((st.fogp[kk + 1] - g) * aw) >> 8;
              b += ((st.fogp[kk + 2] - b) * aw) >> 8;
            }
          }
          // the row that holds the fog line is part ground, part fog
          if (yq + 256 > fq) {
            const fcov = yq + 256 - fq;
            let sh = 21 + ((LITF[x] * 22) >> 8) + DEPB[0];
            sh = sh > 63 ? 63 : sh;
            const kk = (i * 64 + sh) * 3;
            r += ((st.fogp[kk] - r) * fcov) >> 8;
            g += ((st.fogp[kk + 1] - g) * fcov) >> 8;
            b += ((st.fogp[kk + 2] - b) * fcov) >> 8;
          }
        }
        const w = (cov * wleft) >> 8;
        ar += r * w; ag += g * w; ab += b * w;
        wleft -= w;
        if (wleft <= 0) break;
      }
      if (wleft > 0) {
        // sky: the row's colour, the sun's glow and the stratus
        const ys = clampi(y + dsh, 0, H - 1) * 3;
        let r = SKYC[ys], g = SKYC[ys + 1], b = SKYC[ys + 2];
        const dx = x - sunX, dy = y - sunY;
        const d2 = dx * dx + dy * dy;
        if (d2 < 512) {
          const gl = GLOW[d2 >> 1];
          const gw = (gl * (150 + (warm >> 2))) >> 8;
          r += ((255 - r) * gw) >> 8;
          g += ((226 - g) * gw) >> 8;
          b += ((160 - b) * gw) >> 8;
          if (gl > 200) {
            const cw = ((gl - 200) * 4) & 255;
            r += ((255 - r) * cw) >> 8;
            g += ((250 - g) * cw) >> 8;
            b += ((220 - b) * cw) >> 8;
          }
        }
        if (y < 48 && CIR[y] > 0) {
          const tex = TEXF[((x + cirX) & 63) + ((y & 31) << 6)];
          let ca = (tex - 118) * 3;
          ca = ca < 0 ? 0 : ca > 255 ? 255 : ca;
          ca = (ca * CIR[y] * 90) >> 16;
          r += ((255 - r) * ca) >> 8;
          g += ((222 - g) * ca) >> 8;
          b += ((216 - b) * ca) >> 8;
        }
        const ry1 = y > s1y ? y - s1y : s1y - y, ry2 = y > s2y ? y - s2y : s2y - y;
        if (ry1 <= 3 || ry2 <= 3) {
          const sdx = x > s1x ? x - s1x : s1x - x, sdx2 = x > s2x ? x - s2x : s2x - x;
          const px1 = sdx < 24 ? SUNP[((sdx * 256) / 24) | 0] : 0;
          const px2 = sdx2 < 20 ? SUNP[((sdx2 * 256) / 20) | 0] : 0;
          let sa = 0;
          if (ry1 <= 3) sa = (px1 * (255 - ry1 * 64)) >> 8;
          if (ry2 <= 3) {
            const v = (px2 * (204 - ry2 * 51)) >> 8;
            if (v > sa) sa = v;
          }
          sa = (sa * 90) >> 8;
          r += ((255 - r) * sa) >> 8;
          g += ((214 - g) * sa) >> 8;
          b += ((208 - b) * sa) >> 8;
        }
        ar += r * wleft; ag += g * wleft; ab += b * wleft;
      }
      display.setPixel(x, y, ar >> 8, ag >> 8, ab >> 8);
    }
  }
}
