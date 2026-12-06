// ===== Patternflow pattern =====
// Title:   Culm
// Family:  bamboo
// Idea:    A bamboo grove seen against a low sun, six ranks of stems from a pale haze-washed rank far back to a dark blurred stem at the glass, each stem a drifting culm with joints and a gold rim of bloom, while gusts cross the grove as slow fronts that lean the stems in turn and let them ring back.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: damped bending of a standing stem under a gust front, one oscillator per culm; painter's order with aerial perspective; the drawing original, pattern round 369
// Round:   369
// ===============================
// @matrix 64x128
// @knobs Grove=-1..1, Gust=0..4, Haze=-1..1, Sun=0..1
//
// Knob 1: Grove. How many stems stand. At -1 a few fat stems stand far apart and the sun fills the gaps; at 0, the opening, a grove with a bright lane or two; at 1 a thicket where every rank is full and only slivers of the sun get through. Stems grow in from thin as the knob passes them, none pops.
// Knob 2: Gust. How hard the wind blows. At 0 the grove hangs still and only a faint breath moves it; at 2, the opening, gust fronts lean the near stems a few LEDs and the far ones less; at 4 every front bends the grove half over and it rings for seconds.
// Knob 3: Haze. How much air stands between the ranks. At -1 the air is clear, the far ranks are as dark as the near ones and the sun is a hard disc; at 0, the opening, the far ranks go gold-green and the glare spreads; at 1 the haze is thick and the sunbeams show between the stems.
// Knob 4: Sun. How high the sun stands behind the grove. At 0 it hangs low, orange, a disc in the stems; at 0.06, the opening, it sits a hand above the middle; at 1 it is overhead, beyond the top of the panel, and pale light falls in shafts between the stems.
//
// The grove. Forty-nine stems in six ranks, from sixteen thin ones at the back to three wide ones at the front, placed once at load from one 32-bit draw. Each has its own lean, a slow wobble, a spacing of joints and a natural period of swing. Knob 1 turns stems on by a rank of their own, so the set thins evenly.
//
// The wind. Three gust fronts cross the panel left to right on clocks of 60, 80 and 116 seconds, each with its own slow strength, so now and then two meet and the grove bends further than any one of them would send it. Each stem is a damped oscillator and rings back after a front passes. A faint breath runs through all of them out of step.
//
// The light. A glare table around the sun, two layers of fan-shaped beams drifting on their own clocks, and a haze palette from deep green through gold to white. A stem is its dark body, a rim that takes its colour from the haze behind it, and the haze mixed in by rank, so the far stems are pale and the near ones black.
//
// The device twin, culm.h, draws the same frames: every clock is a 32-bit integer in microseconds, the oscillators step in fixed 8 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const NL = 6;
const NC = 64;
const STEP_US = 8000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers (within 0.2%),
// so that the table is the same bit for bit on the device and in the browser
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the ranks, back to front: stems in the thicket, width in Q4 LEDs, edge softness in Q4 (half ramp), sway scale in Q8, fog in Q8
const LN = [22, 16, 11, 7, 5, 3];
const LW = [30, 44, 62, 86, 118, 172];
const LS = [8, 10, 14, 20, 28, 48];
const LA = [90, 140, 205, 282, 384, 560];
const LF = [110, 84, 58, 36, 20, 8];
const IS = [0, 0, 0, 0, 0, 0]; // 32768 / softness, by rank
for (let l = 0; l < NL; l++) IS[l] = Math.floor(32768 / LS[l]);
// a stem's lit side and its shadow side by rank
const LIT = [
  [58, 120, 64],
  [44, 100, 48],
  [30, 78, 34],
  [20, 54, 24],
  [12, 34, 16],
  [6, 18, 8],
];
const SHD = [
  [20, 50, 30],
  [14, 38, 22],
  [8, 26, 14],
  [5, 16, 9],
  [3, 9, 5],
  [1, 4, 2],
];

const BX = new Int16Array(NC); // base centre, Q4 LEDs
const WQ = new Int16Array(NC); // width, Q4
const LY = new Uint8Array(NC); // rank
const RK = new Uint8Array(NC); // the order stems switch on in
const LEAN = new Int16Array(NC); // lean over the whole height, Q4
const CUR = new Int16Array(NC); // wobble amplitude, Q4
const CPH = new Uint16Array(NC);
const CFQ = new Uint8Array(NC);
const SP = new Uint8Array(NC); // rows between joints
const OFF = new Uint8Array(NC);
const W2 = new Int32Array(NC); // omega squared, Q8
const CZ = new Int32Array(NC); // damping, Q8
const TPH = new Uint16Array(NC); // the stem's own turn in the breath
const D = new Int32Array(NC); // tip displacement, Q8 LEDs
const V = new Int32Array(NC); // its speed, Q8 LEDs a second
const P = new Int16Array(NC); // how far on this stem is, 0..255, this frame
const TIP = new Int32Array(NC); // tip displacement as drawn, Q4
const NPH = new Int32Array(NC); // joint counter while drawing

const BEND = new Int16Array(H); // how a stem bends by row, 0 at the foot to 256 at the top
const TAPER = new Int16Array(H); // width by row
const RIMP = new Uint8Array(257); // rim light by distance from the stem's middle
const RCP = new Int32Array(256); // reciprocal for the fan of beams
const RHW = new Int32Array(1024); // reciprocal of a half width in Q4, Q16
const GLT = new Uint8Array(1024); // glare by squared distance over 16
const BEAM = new Uint8Array(256);
const BEAM2 = new Uint8Array(256);
const HR = new Uint8Array(256);
const HG = new Uint8Array(256);
const HB = new Uint8Array(256);
const ROWB = new Int16Array(H);
const DX2 = new Int32Array(W);
const BGI = new Uint8Array(W);
const BGR = new Uint8Array(W);
const BGG = new Uint8Array(W);
const BGB = new Uint8Array(W);
const ROW = new Int32Array(W * 3);
const FOG = new Int32Array(NL);

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);

// one stop of a palette at index i, into tr, tg, tbl
let tr = 0, tg = 0, tbl = 0;
function stopAt(stops, i) {
  let s = 0;
  while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
  const a = stops[s], b = stops[s + 1];
  const span = b[0] - a[0];
  const t = span > 0 ? (((i - a[0]) * 256) / span) | 0 : 0;
  tr = lerp(a[1], b[1], t);
  tg = lerp(a[2], b[2], t);
  tbl = lerp(a[3], b[3], t);
}

// the haze palette by the sun: low, middle, high
const HAZE = [
  [[0, 3, 7, 4], [50, 14, 34, 14], [100, 70, 92, 36], [150, 170, 160, 60], [200, 235, 200, 100], [235, 255, 236, 160], [255, 255, 250, 220]],
  [[0, 3, 9, 8], [50, 12, 38, 28], [100, 48, 100, 40], [150, 130, 160, 40], [200, 220, 205, 80], [235, 255, 238, 160], [255, 255, 252, 230]],
  [[0, 3, 10, 12], [50, 10, 44, 40], [100, 36, 110, 76], [150, 100, 170, 84], [200, 190, 222, 130], [235, 238, 248, 190], [255, 255, 255, 240]],
];

function vdc(k) {
  let r = 0, f = 128;
  while (k > 0) {
    if (k & 1) r += f;
    k >>= 1;
    f >>= 1;
  }
  return r;
}

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  let c = 0;
  for (let l = 0; l < NL; l++) {
    const n = LN[l];
    const sp = (1216 / n) | 0;
    for (let k = 0; k < n; k++) {
      LY[c] = l;
      const jm = (sp * 7 / 10) | 0;
      const jit = (rnd() % jm) - (jm >> 1);
      BX[c] = -40 + k * sp + (sp >> 1) + jit;
      WQ[c] = LW[l] + (rnd() % (LW[l] >> 2)) - (LW[l] >> 3);
      RK[c] = vdc(k) + (l * 29) % 31;
      LEAN[c] = (rnd() % 120) - 60;
      CUR[c] = 4 + (rnd() % (6 + l * 2));
      CPH[c] = rnd() & 1023;
      CFQ[c] = 3 + (rnd() % 4);
      SP[c] = 11 + l * 2 + (rnd() % 9);
      OFF[c] = rnd() % 30;
      const fi = rnd() % 16;
      W2[c] = 2048 + fi * 280;
      CZ[c] = 170 + fi * 9;
      TPH[c] = rnd() & 1023;
      D[c] = 0;
      V[c] = 0;
      c++;
    }
  }
  for (let y = 0; y < H; y++) {
    const u = (127 - y) * 256;
    const q = (u / 127) | 0;
    BEND[y] = (q * q) >> 8;
    TAPER[y] = 232 + ((y * 48) >> 7);
  }
  for (let i = 0; i <= 256; i++) {
    const t = i < 130 ? 0 : ((i - 130) * 256) / 126;
    const s = (t * t * (768 - 2 * t)) >> 17;
    RIMP[i] = s > 255 ? 255 : s;
  }
  for (let i = 0; i < 256; i++) RCP[i] = i > 0 ? Math.floor(65536 / i) : 65536;
  for (let i = 1; i < 1024; i++) RHW[i] = Math.floor(65536 / i);
  RHW[0] = 65536;
  // glare: a broad halo and a hard core, both rational so they are the same on the device
  for (let i = 0; i < 1024; i++) {
    const r2 = i * 16;
    const halo = Math.floor((255 * 700) / (700 + r2));
    const k = Math.floor((255 * 30) / (30 + r2));
    const core = (k * k) >> 8;
    const g = ((halo * 170) >> 8) + core;
    GLT[i] = g > 255 ? 255 : g;
  }
  // two scales of fan beams: smooth noise from the generator
  for (let t = 0; t < 2; t++) {
    const n = t === 0 ? 24 : 9;
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(rnd() & 255);
    const tbl = t === 0 ? BEAM : BEAM2;
    for (let i = 0; i < 256; i++) {
      const f = i * n;
      const i0 = (f >> 8) % n, i1 = (i0 + 1) % n, fr = f & 255;
      const a = pts[i0], b = pts[i1];
      const s = (fr * fr * (768 - 2 * fr)) >> 16;
      const v = a + (((b - a) * s) >> 8);
      tbl[i] = v > 255 ? 255 : v;
    }
  }
}

function newState() {
  return {
    built: false,
    sun1: 0x20000000, sun2: 0x70000000, hz1: 0x10000000, hz2: 0x90000000,
    g0: 0x30000000, g1: 0x80000000, g2: 0xc0000000, e0: 0x10000000, e1: 0x60000000, e2: 0xa0000000,
    tb: 0, bm1: 0, bm2: 0x40000000,
    acc: 0, pal: -1,
    grove: 256, gust: 128, haze: 128, sun: 15,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  params.st.built = true;
}

// one physics step of 8 ms: the wind at each stem, then its oscillator
function step(st) {
  const gk = st.gust;
  const a0 = 64 + (((SIN[st.e0 >>> 22] + 16384) * 192) >> 15);
  const a1 = 64 + (((SIN[st.e1 >>> 22] + 16384) * 192) >> 15);
  const a2 = 64 + (((SIN[st.e2 >>> 22] + 16384) * 192) >> 15);
  const x0 = -24 + (((st.g0 >>> 16) * 300) >> 16);
  const x1 = -24 + (((st.g1 >>> 16) * 300) >> 16);
  const x2 = -24 + (((st.g2 >>> 16) * 300) >> 16);
  const tb = st.tb >>> 22;
  for (let c = 0; c < NC; c++) {
    const cx = BX[c] >> 4;
    let g = 0;
    let dx = cx - x0;
    let b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a0) >> 8;
    dx = cx - x1;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a1) >> 8;
    dx = cx - x2;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a2) >> 8;
    const breath = 30 + ((SIN[(tb + TPH[c]) & 1023] * 18) >> 14);
    const wind = ((g * 3) >> 3) + breath;
    // the displacement the wind would hold the stem at, Q8 LEDs, then the force that holds it there
    const target = (gk * wind) >> 3;
    const force = (W2[c] * target) >> 8;
    const a = force - ((W2[c] * D[c]) >> 8) - ((CZ[c] * V[c]) >> 8);
    V[c] += (a * 131) >> 14;
    D[c] += (V[c] * 131) >> 14;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.grove = Math.floor(70 + (k1 + 1) * 120);
  st.gust = Math.floor(k2 * 64);
  st.haze = Math.floor((k3 + 1) * 128);
  st.sun = Math.floor(k4 * 256);

  const us = Math.round(dt * 1e6);
  st.sun1 = (st.sun1 + Math.imul(us, 19)) >>> 0;
  st.sun2 = (st.sun2 + Math.imul(us, 29)) >>> 0;
  st.hz1 = (st.hz1 + Math.imul(us, 23)) >>> 0;
  st.hz2 = (st.hz2 + Math.imul(us, 41)) >>> 0;
  st.g0 = (st.g0 + Math.imul(us, 71)) >>> 0;
  st.g1 = (st.g1 + Math.imul(us, 53)) >>> 0;
  st.g2 = (st.g2 + Math.imul(us, 37)) >>> 0;
  st.e0 = (st.e0 + Math.imul(us, 13)) >>> 0;
  st.e1 = (st.e1 + Math.imul(us, 17)) >>> 0;
  st.e2 = (st.e2 + Math.imul(us, 11)) >>> 0;
  st.tb = (st.tb + Math.imul(us, 211)) >>> 0;
  st.bm1 = (st.bm1 + Math.imul(us, 7)) >>> 0;
  st.bm2 = (st.bm2 - Math.imul(us, 5)) >>> 0;

  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;

  // the sun's place and the air this frame
  const sunH = st.sun;
  const sx = 32 + ((SIN[st.sun1 >>> 22] * 10) >> 14) + ((SIN[st.sun2 >>> 22] * 6) >> 14);
  const sy = 62 - ((150 * sunH) >> 8);
  const hz = st.haze + ((SIN[st.hz1 >>> 22] * 22) >> 14) + ((SIN[st.hz2 >>> 22] * 14) >> 14);
  const hzk = hz < 0 ? 0 : hz > 256 ? 256 : hz;
  const fogScale = 90 + ((hzk * 330) >> 8);
  for (let l = 0; l < NL; l++) {
    const f = (LF[l] * fogScale) >> 8;
    FOG[l] = f > 240 ? 240 : f;
  }
  const glareK = 120 + ((hzk * 100) >> 8);
  const beamK = 40 + ((hzk * 190) >> 8);
  const bp1 = st.bm1 >>> 22, bp2 = st.bm2 >>> 22;

  // the haze palette: low sun to high sun, built again only when the sun knob moves
  if (st.pal !== sunH) {
    st.pal = sunH;
    const s = sunH < 128 ? sunH * 2 : (sunH - 128) * 2;
    const ss = s > 255 ? 255 : s;
    const a = sunH < 128 ? 0 : 1;
    for (let i = 0; i < 256; i++) {
      stopAt(HAZE[a], i);
      const ar = tr, ag = tg, ab = tbl;
      stopAt(HAZE[a + 1], i);
      HR[i] = lerp(ar, tr, ss);
      HG[i] = lerp(ag, tg, ss);
      HB[i] = lerp(ab, tbl, ss);
    }
  }
  // the row baseline: brighter high up, a lift of ground mist low down
  for (let y = 0; y < H; y++) {
    let b = 150 - ((y * 56) >> 7) + ((hzk * 36) >> 8);
    const m = y - 108;
    if (m > -20 && m < 20) b += (20 - (m < 0 ? -m : m));
    if (y > 116) b -= (y - 116) * 4;
    ROWB[y] = b;
  }
  for (let x = 0; x < W; x++) {
    const d = x - sx;
    DX2[x] = d * d;
  }

  // presence by stem and the joint counters
  for (let c = 0; c < NC; c++) {
    let p = (st.grove - RK[c]) * 4;
    p = p < 0 ? 0 : p > 255 ? 255 : p;
    P[c] = p;
    TIP[c] = (D[c] * LA[LY[c]]) >> 12;
    NPH[c] = OFF[c];
  }

  for (let y = 0; y < H; y++) {
    const dy = y - sy;
    const dy2 = dy * dy;
    const ady = (dy < 0 ? -dy : dy) + 16;
    const rcp = RCP[ady > 255 ? 255 : ady];
    const rb = ROWB[y];
    // background: the haze lit by the sun
    for (let x = 0; x < W; x++) {
      let gi = (DX2[x] + dy2) >> 4;
      gi = gi > 1023 ? 1023 : gi;
      const gl = (GLT[gi] * glareK) >> 8;
      const rc = (((x - sx) * rcp) >> 7) & 255;
      const bm = (BEAM[(rc + bp1) & 255] + BEAM2[(rc * 3 + bp2) & 255]) >> 1;
      const bmv = ((bm - 96) * beamK * (gl + 40)) >> 16;
      let lum = rb + gl + (bmv > 0 ? bmv : bmv >> 1);
      lum = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      BGI[x] = lum;
      const r = HR[lum], g = HG[lum], b = HB[lum];
      BGR[x] = r;
      BGG[x] = g;
      BGB[x] = b;
      ROW[x * 3] = r;
      ROW[x * 3 + 1] = g;
      ROW[x * 3 + 2] = b;
    }
    // the stems, back to front
    for (let c = 0; c < NC; c++) {
      let ph = NPH[c] + 1;
      const sp = SP[c];
      if (ph >= sp) ph = 0;
      NPH[c] = ph;
      const p = P[c];
      if (p === 0) continue;
      const l = LY[c];
      const node = ph < 1 + (l >> 1);
      let cx = BX[c] + ((LEAN[c] * (127 - y)) >> 7) + ((CUR[c] * SIN[(y * CFQ[c] + CPH[c]) & 1023]) >> 14) + ((TIP[c] * BEND[y]) >> 8);
      let hw = (WQ[c] * TAPER[y]) >> 9;
      hw = (hw * (192 + (p >> 2))) >> 8;
      if (node) hw += 3 + l;
      const soft = LS[l];
      let x0 = (cx - hw - soft) >> 4;
      let x1 = (cx + hw + soft) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (x1 < x0) continue;
      const ihw = RHW[hw > 1023 ? 1023 : hw];
      const is = IS[l];
      const fog = FOG[l];
      const lit = LIT[l], shd = SHD[l];
      const sideR = sx * 16 > cx;
      for (let x = x0; x <= x1; x++) {
        const d = (x << 4) + 8 - cx;
        const ad = d < 0 ? -d : d;
        let a = ((hw + soft - ad) * is) >> 8;
        a = a > 255 ? 255 : a;
        if (a <= 0) continue;
        a = (a * p) >> 8;
        let au = (ad * ihw) >> 8;
        au = au > 256 ? 256 : au;
        const toward = (d > 0) === sideR;
        let rim = RIMP[au];
        rim = toward ? rim : (rim * 40) >> 8;
        const bi = BGI[x];
        rim = (rim * (bi + 40 > 255 ? 255 : bi + 40)) >> 8;
        const lt = 128 + (toward ? au >> 1 : -(au >> 1));
        let r = shd[0] + (((lit[0] - shd[0]) * lt) >> 8);
        let g = shd[1] + (((lit[1] - shd[1]) * lt) >> 8);
        let b = shd[2] + (((lit[2] - shd[2]) * lt) >> 8);
        if (node) {
          r += 16;
          g += 22;
          b += 6;
        }
        const hr = BGR[x], hg = BGG[x], hb = BGB[x];
        r += ((hr - r) * rim) >> 8;
        g += ((hg - g) * rim) >> 8;
        b += ((hb - b) * rim) >> 8;
        r += ((hr - r) * fog) >> 8;
        g += ((hg - g) * fog) >> 8;
        b += ((hb - b) * fog) >> 8;
        const o = x * 3;
        ROW[o] += ((r - ROW[o]) * a) >> 8;
        ROW[o + 1] += ((g - ROW[o + 1]) * a) >> 8;
        ROW[o + 2] += ((b - ROW[o + 2]) * a) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const o = x * 3;
      const r = ROW[o], g = ROW[o + 1], b = ROW[o + 2];
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
