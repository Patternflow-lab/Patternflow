// ===== Patternflow pattern =====
// Title:   Prominence
// Family:  prominence
// Idea:    Magnetic arches of glowing plasma stand on the edge of the Sun, each a bundle of threads that braid, shiver and rain bright knots down both legs, until one lifts, twists, tears away and leaves a white-hot ribbon pair and a new arcade of small loops growing where it stood.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: solar prominences and coronal rain seen in hydrogen-alpha light (Angelo Secchi's drawings of prominences, 1860s, year from memory), the kink instability of a twisted flux rope (Martin Kruskal and Martin Schwarzschild, 1954; Tibor Török and Bernhard Kliem, 2005, years from memory), post-flare loops, drawn as quadratic B-spline strokes into one emission buffer that a colour table reads
// Round:   367
// ===============================
// @matrix 64x128
// @knobs Span=-1..1, Twist=0..4, Rain=-1..1, Heat=0..1
//
// Knob 1: Span. How far apart the arches plant their feet. At the bottom they are tall narrow hedges of threads, a
//   few LEDs across and most of the panel high, and there are five of them; in the middle they are classic arches;
//   at the top two wide low arcades span the panel.
// Knob 2: Twist. How much the threads braid. At the bottom the arches are calm and one lets go about every two
//   minutes; in the middle the threads cross each other and an arch breaks away about once a minute; at the top the
//   arches are tight ropes that kink and erupt as soon as the last arcade has grown, about every 48 seconds.
// Knob 3: Rain. How much cool plasma drains. At the bottom none falls; in the middle bright knots slide off the top
//   and down both legs and splash on the limb; at the top it streams.
// Knob 4: Heat. Which light the Sun is seen in. At the bottom it is hydrogen-alpha, crimson and thick with a fringe of
//   spicules and a mottled disc; in the middle it is gold; at the top it is hot and pale violet-white, the threads
//   fine and tight, the disc dark and the corona a haze.

const W = 64;
const H = 128;
const NA = 5; // arch slots
const NT = 6; // threads in a slot, at most
const NB = 24; // rain knots
const NF = 8; // flashes on the limb
const SECOND = 1000000;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// t over life in 1/256, kept inside 32 bits
function ratio(t, life) {
  return Math.min(256, (((t >> 8) * 256) / (life >> 8)) | 0);
}

function isqrt(n) {
  let r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

// sqrt(1 - (i / 255)^2) in Q8, by integers
const SQ = new Int16Array(256);
for (let i = 0; i < 256; i++) SQ[i] = Math.floor((isqrt((65025 - i * i) * 256) * 256) / 4080);
// where on a quarter arch, in 1/256 of it, the point is whose height is i/255 of the apex (SIGU), and whose
// distance from the apex's column is i/255 of the half span (SIGC)
const SIGU = new Uint8Array(256), SIGC = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let k = 0;
  const target = Math.floor((i * 16384) / 255);
  while (k < 1024 && SIN[k] < target) k++;
  SIGU[i] = Math.min(255, k >> 2);
  let c = 0;
  while (c < 1024 && SIN[(c + 1024) & 4095] > target) c++;
  SIGC[i] = Math.min(255, c >> 2);
}
// a thread's brightness along a quarter arch, from the foot (0) to the apex (255): bright legs, a dimmer top
const BRT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const r = 255 - i;
  BRT[i] = 120 + ((135 * ((r * r) >> 8)) >> 8);
}
// quadratic B-spline weights for a sample 0 to 15 sixteenths past the middle of a LED minus a half
const QW0 = new Uint8Array(16), QW1 = new Uint8Array(16), QW2 = new Uint8Array(16);
for (let d = 0; d < 16; d++) {
  const w0 = (128 * (16 - d) * (16 - d) + 128) >> 8;
  const w2 = (128 * d * d + 128) >> 8;
  QW0[d] = w0;
  QW2[d] = w2;
  QW1[d] = 256 - w0 - w2 > 255 ? 255 : 256 - w0 - w2;
}
// the limb, in sixteenths of a LED: it bulges up in the middle
const LIMB = new Int16Array(W);
for (let x = 0; x < W; x++) LIMB[x] = 1568 + Math.floor(((2 * x - 63) * (2 * x - 63)) / 70);

// the mottled network of the disc, one tile of 64 x 64 made of 16 x 16 cells: bright where a cell's border runs
const NET = new Uint8Array(64 * 64);
{
  const JX = new Uint8Array(16), JY = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    JX[i] = hsh(i, 3) >> 5;
    JY[i] = hsh(i, 9) >> 5;
  }
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      let f1 = 1 << 30, f2 = 1 << 30;
      const cx = x >> 4, cy = y >> 4;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const gx = (cx + i + 4) & 3, gy = (cy + j + 4) & 3;
          const px = (cx + i) * 16 + 4 + JX[gy * 4 + gx];
          const py = (cy + j) * 16 + 4 + JY[gy * 4 + gx];
          const d = (x - px) * (x - px) + (y - py) * (y - py);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
      const e = isqrt(f2 * 64) - isqrt(f1 * 64); // the edge's distance in 1/8 LED
      NET[y * 64 + x] = clampi(255 - e * 9, 0, 255);
    }
}
// the haze above the limb, by rows above it
const HAZE = new Uint8Array(32);
for (let i = 0; i < 32; i++) HAZE[i] = Math.floor((255 * 20 * 2 + 20 + i * i) / (2 * (20 + i * i)));
// the glow at a foot, by (dx^2 + (2 dy)^2) / 4
const PLG = new Uint8Array(64);
for (let i = 0; i < 64; i++) PLG[i] = (255 * (64 - i) * (64 - i) * 2 + 4096) >> 13;
// a flash along the limb, by distance
const FLH = new Uint8Array(24);
for (let i = 0; i < 24; i++) FLH[i] = Math.floor((255 * 14 * 2 + 14 + i * i) / (2 * (14 + i * i)));
// a spicule's profile over its life, 0..255: up and down
const SPP = new Uint8Array(256);
for (let i = 0; i < 170; i++) SPP[i] = isqrt(Math.floor((4 * i * (170 - i) * 255) / 28900) * 255);
// a spicule's width in the columns of its pair, and its own height and speed
const SPH = new Uint8Array(32), SPR = new Uint8Array(32), SPO = new Uint8Array(32);
for (let i = 0; i < 32; i++) {
  SPH[i] = 3 + (hsh(i, 41) % 8);
  SPR[i] = 20 + (hsh(i, 77) % 55);
  SPO[i] = hsh(i, 5);
}

// the colour table: three bands of five anchors each, at emission 0, 128, 384, 704 and 1023
const ANCH = [0, 128, 384, 704, 1023];
const BAND = [
  [[0, 0, 0], [58, 3, 6], [190, 24, 18], [255, 105, 48], [255, 235, 205]], // hydrogen-alpha
  [[0, 0, 0], [52, 26, 2], [170, 98, 8], [255, 185, 55], [255, 244, 205]], // gold
  [[0, 0, 0], [30, 8, 62], [104, 48, 196], [196, 156, 255], [255, 250, 255]], // hot
];

function buildPal(PAL, hq) {
  // hq 0..64: 0 to 32 hydrogen-alpha to gold, 32 to 64 gold to hot
  const lo = hq <= 32 ? 0 : 1;
  const m = hq <= 32 ? hq * 8 : (hq - 32) * 8; // 0..256
  let seg = 0;
  for (let e = 0; e < 1024; e++) {
    while (seg < 3 && e > ANCH[seg + 1]) seg++;
    const e0 = ANCH[seg], e1 = ANCH[seg + 1];
    const t = Math.floor(((e - e0) * 256) / (e1 - e0));
    for (let c = 0; c < 3; c++) {
      const a0 = BAND[lo][seg][c], a1 = BAND[lo][seg + 1][c];
      const b0 = BAND[lo + 1][seg][c], b1 = BAND[lo + 1][seg + 1][c];
      const va = a0 + (((a1 - a0) * t) >> 8);
      const vb = b0 + (((b1 - b0) * t) >> 8);
      PAL[e * 3 + c] = va + (((vb - va) * m) >> 8);
    }
  }
}

// ---------------------------------------------------------------- state
function newState() {
  const st = {
    rs: 0x1b5e3c27,
    p: new Uint32Array([0x13000000, 0x91000000, 0x54000000, 0x2a000000, 0xc7000000, 0x68000000]),
    spanS: 128, twS: 128, rainS: 128, heatS: 0, hq: -1,
    ready: 0, erUs: 44 * SECOND,
    sMode: new Uint8Array(NA), sT: new Int32Array(NA), sLife: new Int32Array(NA), sWait: new Int32Array(NA),
    sX: new Int32Array(NA), sRa: new Int32Array(NA), sRh: new Int32Array(NA), sLean: new Int32Array(NA),
    sNt: new Uint8Array(NA), sTurn: new Int32Array(NA), sG: new Int32Array(NA),
    sPh: new Uint16Array(NA * NT), sGt: new Uint16Array(NA * NT), sSp: new Int16Array(NA * NT),
    sSw1: new Uint32Array(NA), sSw2: new Uint32Array(NA), sR1: new Int32Array(NA), sR2: new Int32Array(NA),
    sEx: new Int32Array(NA), // an arcade's ceiling, sixteenths of a LED
    bSl: new Int8Array(NB).fill(-1), bTh: new Uint8Array(NB), bPos: new Int32Array(NB), bVel: new Int32Array(NB), bG: new Int32Array(NB),
    bAcc: 0,
    fX: new Int32Array(NF), fE: new Int32Array(NF), fR: new Int32Array(NF),
    // what a frame is drawn from, made once in update
    dX: new Int32Array(NA), dY: new Int32Array(NA), dAL: new Int32Array(NA), dAR: new Int32Array(NA), dH: new Int32Array(NA),
    dTw: new Int32Array(NA), dG: new Int32Array(NA), dTn: new Int32Array(NA), dNt: new Uint8Array(NA),
    spread: 0, thrK: 0, gainK: 256, discK: 256, hazeK: 0, spK: 256,
    E: new Uint16Array(W * H), PAL: new Uint8Array(1024 * 3),
  };
  return st;
}

export function setup(params) {
  params.st = newState();
}

function rnd(st) {
  let s = st.rs;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.rs = s >>> 0;
  return st.rs;
}

// where each slot's family sits among the others: a big arch, a middle one, small ones
const SLOT_A = [300, 190, 128, 166, 104]; // multipliers on the span, Q8
const SLOT_H = [290, 168, 92, 132, 70]; // and on the height, Q8

function spawn(st, i, kSpan) {
  const r = rnd(st), r2 = rnd(st);
  st.sMode[i] = 1;
  st.sT[i] = 0;
  st.sLife[i] = 34 * SECOND + (((r >>> 8) & 0xffff) * 580);
  st.sRa[i] = SLOT_A[i] * (205 + ((r >>> 4) & 100)) >> 8;
  st.sRh[i] = SLOT_H[i] * (215 + ((r >>> 12) & 82)) >> 8;
  st.sLean[i] = ((r2 >>> 4) & 255) - 128;
  st.sNt[i] = 4 + ((r2 >>> 12) & 1);
  st.sTurn[i] = 70 + ((r2 >>> 14) & 63);
  st.sG[i] = 0;
  st.sSw1[i] = r;
  st.sSw2[i] = r2;
  st.sR1[i] = 100 + ((r2 >>> 20) & 90);
  st.sR2[i] = 150 + ((r >>> 20) & 127);
  const nt = st.sNt[i];
  for (let j = 0; j < NT; j++) {
    st.sPh[i * NT + j] = (hsh(i * 16 + j, (r >>> 3) & 255) << 4) & 4095;
    st.sGt[i * NT + j] = 190 + (hsh(j, (r >>> 9) & 255) >> 2);
    const tj = nt > 1 ? Math.trunc(((2 * j - (nt - 1)) * 256) / (nt - 1)) : 0;
    st.sSp[i * NT + j] = tj + ((hsh(i * 8 + j, 17) >> 3) - 16);
  }
  // the feet go where the others are not: the best of six tries
  const aq = 112 + ((st.spanS * 336) >> 8);
  const a = (aq * st.sRa[i]) >> 8;
  let best = 0, bestD = -1;
  for (let k = 0; k < 6; k++) {
    const rr = rnd(st);
    const lo = clampi(a + 48, 48, 600), hi = clampi(1008 - a - 48, 400, 960);
    const x = lo + ((((rr >>> 8) & 0xffff) * (hi - lo)) >> 16);
    let dmin = 1 << 20;
    for (let o = 0; o < NA; o++) {
      if (o === i || st.sMode[o] === 0) continue;
      const d = Math.abs(x - st.sX[o]);
      if (d < dmin) dmin = d;
    }
    if (dmin > bestD) { bestD = dmin; best = x; }
  }
  st.sX[i] = best;
}

function addFlash(st, x, e, rad) {
  let k = -1, lowest = 1 << 30;
  for (let i = 0; i < NF; i++) {
    if (st.fE[i] < lowest) { lowest = st.fE[i]; k = i; }
  }
  if (k < 0) return;
  st.fX[k] = x;
  st.fE[k] = e;
  st.fR[k] = rad;
}

// the arch's drawn size, from the knobs and its own multipliers
function derive(st) {
  const aq = 112 + ((st.spanS * 336) >> 8); // 7 to 28 LEDs of half span
  const hq = 1024 - (((aq - 112) * 3) >> 1);
  const tw = st.twS; // 0..256
  for (let i = 0; i < NA; i++) {
    const m = st.sMode[i];
    if (m === 0) { st.dG[i] = 0; continue; }
    let a = (aq * st.sRa[i]) >> 8;
    let h = (hq * st.sRh[i]) >> 8;
    // the sway: the apex breathes and the whole arch drifts a little
    const s1 = SIN[(st.sSw1[i] >>> 20) & 4095], s2 = SIN[(st.sSw2[i] >>> 20) & 4095];
    h += (h * s1) >> 16;
    a += (a * s2) >> 16;
    // the feet creep the way the arch leans, a little more than a LED in ten seconds
    let x = st.sX[i] + ((s2 * 66) >> 14) + (m === 1 ? (st.sLean[i] * (st.sT[i] >> 12)) >> 14 : 0);
    let g = st.sG[i];
    // and in its calm life an arch brightens and dims over half a minute on its own
    if (m === 1) g = (g * (256 + (s1 >> 8))) >> 8;
    let twAmp = 8 + ((tw * 72) >> 8); // sixteenths of a LED
    let turn = st.sTurn[i];
    const t = st.sT[i];
    if (m === 2) {
      // the rise: slow at first, then faster, the threads wind tighter and the arch heats
      const s = ratio(t, st.sLife[i]);
      const e = (s * s) >> 8;
      h += (h * e * 300) >> 16;
      a += (a * e) >> 9;
      twAmp = Math.min(90, twAmp + ((twAmp * e * 2) >> 8));
      turn += (e * 40) >> 8;
      g = g + ((e * 330) >> 8);
    } else if (m === 3) {
      const s = ratio(t, 3500000);
      const e = (s * s) >> 8;
      h = h * 3 + ((h * e * 6) >> 8);
      a += (a * (s + e)) >> 9;
      twAmp = 90;
      turn += 40 + (s >> 3);
      g = clampi(600 - ((s * 600) >> 8), 0, 600);
    } else if (m === 4) {
      const s = ratio(t, 12 * SECOND);
      h = ((st.sEx[i] * (256 - (((256 - s) * (256 - s)) >> 8))) >> 8) + 40;
      a = (a * 190) >> 8;
      twAmp = 6;
      turn = 60;
    }
    if (m === 1 && h > 1150) h = 1150;
    if (h > 30000) h = 30000;
    const lean = st.sLean[i];
    st.dAL[i] = (a * (256 - lean)) >> 8;
    st.dAR[i] = (a * (256 + lean)) >> 8;
    const ae = Math.max(st.dAL[i], st.dAR[i]);
    if (x < ae + 40) x = ae + 40;
    if (x > 1008 - ae - 40) x = 1008 - ae - 40;
    if (x < 48) x = 48;
    st.dX[i] = x;
    st.dY[i] = LIMB[x >> 4] + 8;
    st.dH[i] = h;
    st.dTw[i] = twAmp;
    st.dTn[i] = turn;
    st.dG[i] = g;
    st.dNt[i] = m === 4 ? 5 : st.sNt[i];
  }
}

function step(st, us, kSpan, kTwist, kRain, kHeat) {
  const p = st.p;
  // the knobs, smoothed so that a turn of one slides the picture and does not jump it
  const spanT = Math.floor((kSpan + 1) * 128 + 0.5);
  const twT = Math.floor(kTwist * 64 + 0.5);
  const rainT = Math.floor((kRain + 1) * 128 + 0.5);
  const heatT = Math.floor(kHeat * 256 + 0.5);
  st.spanS += (spanT - st.spanS) >> 3;
  st.twS += (twT - st.twS) >> 3;
  st.rainS += (rainT - st.rainS) >> 3;
  st.heatS += (heatT - st.heatS) >> 3;
  if (Math.abs(spanT - st.spanS) < 8) st.spanS = spanT;
  if (Math.abs(twT - st.twS) < 8) st.twS = twT;
  if (Math.abs(rainT - st.rainS) < 8) st.rainS = rainT;
  if (Math.abs(heatT - st.heatS) < 8) st.heatS = heatT;
  const heat = st.heatS; // 0..256
  st.spread = 36 - ((heat * 18) >> 8);
  st.gainK = 256 - ((heat * 50) >> 8);
  st.discK = 256 - ((heat * 205) >> 8);
  st.hazeK = 40 + ((heat * 190) >> 8);
  st.spK = 256 - ((heat * 200) >> 8);
  // cool plasma that drains lights the legs, and a tight rope runs hotter: about 1.3 to 2.9 of a thread's own value
  st.thrK = 230 + ((st.rainS * 540) >> 8) + ((Math.min(256, st.twS) * 110) >> 8);

  p[0] = (p[0] + Math.imul(us, 1887)) >>> 0; // the flow along the threads
  p[1] = (p[1] + Math.imul(us, 1048)) >>> 0; // the braid turning
  p[2] = (p[2] + Math.imul(us, 23)) >>> 0; // the disc
  p[3] = (p[3] + Math.imul(us, 17)) >>> 0;
  p[4] = (p[4] + us) >>> 0; // time for the spicules

  // how many arches the span asks for: five hedges down to two arcades
  const want = clampi(5 - (((st.spanS * 3) / 256) | 0), 2, 5);
  // the eruption clock
  st.erUs -= us;
  let erOn = 0;
  for (let i = 0; i < NA; i++) if (st.sMode[i] >= 2) erOn = 1;

  for (let i = 0; i < NA; i++) {
    const m = st.sMode[i];
    if (m === 0) {
      st.sWait[i] -= us;
      if (st.sWait[i] <= 0 && i < want) spawn(st, i, kSpan);
      continue;
    }
    st.sT[i] += us;
    st.sSw1[i] = (st.sSw1[i] + Math.imul(us, st.sR1[i])) >>> 0;
    st.sSw2[i] = (st.sSw2[i] + Math.imul(us, st.sR2[i])) >>> 0;
    if (m === 1) {
      // fade in over six seconds, out over five at the end of its life or when the span wants fewer
      const t = st.sT[i];
      let tg = 256;
      if (t < 6 * SECOND) tg = ratio(t, 6 * SECOND);
      const lifeEnd = st.sLife[i] - 5 * SECOND;
      if (t > lifeEnd) tg = Math.max(0, ratio(st.sLife[i] - t, 5 * SECOND));
      if (i >= want) tg = 0;
      if (st.sG[i] < tg) st.sG[i] = Math.min(tg, st.sG[i] + ((us * 256) / (6 * SECOND) | 0) + 1);
      else if (st.sG[i] > tg) st.sG[i] = Math.max(tg, st.sG[i] - ((us * 256) / (2 * SECOND) | 0) - 1);
      if ((t > st.sLife[i] || i >= want) && st.sG[i] <= 0) {
        st.sMode[i] = 0;
        st.sWait[i] = 1500000 + (rnd(st) >>> 12) % 5000000;
      }
    } else if (m === 2) {
      if (st.sT[i] >= st.sLife[i]) {
        st.sMode[i] = 3;
        st.sT[i] = 0;
        addFlash(st, st.dX[i] - st.dAL[i], 900, 9);
        addFlash(st, st.dX[i] + st.dAR[i], 900, 9);
      }
    } else if (m === 3) {
      if (st.sT[i] >= 3500000) {
        // it has gone: a ribbon of white at each foot, and an arcade where it stood
        addFlash(st, st.dX[i] - st.dAL[i], 1023, 9);
        addFlash(st, st.dX[i] + st.dAR[i], 1023, 9);
        st.sMode[i] = 4;
        st.sT[i] = 0;
        st.sEx[i] = ((st.sRh[i] * 700) >> 8) + 120;
        st.sG[i] = 600;
      }
    } else if (m === 4) {
      st.sG[i] = Math.max(0, 600 - ((ratio(st.sT[i], 30 * SECOND) * 600) >> 8));
      if (st.sT[i] >= 30 * SECOND) {
        st.sMode[i] = 0;
        st.sWait[i] = 2000000 + (rnd(st) >>> 12) % 6000000;
        st.sG[i] = 0;
      }
    }
  }
  if (st.erUs <= 0) {
    // pick a calm, full arch, the biggest of two tries; then set the next time
    if (!erOn) {
      let pick = -1;
      const r = rnd(st);
      for (let k = 0; k < NA; k++) {
        const i = (k + (r >>> 9)) % NA;
        if (st.sMode[i] === 1 && st.sT[i] > 12 * SECOND && st.sG[i] >= 250 && i < 3) { pick = i; break; }
      }
      if (pick >= 0) {
        st.sX[pick] += (st.sLean[pick] * (st.sT[pick] >> 12)) >> 14; // it keeps where it has crept to
        st.sMode[pick] = 2;
        st.sT[pick] = 0;
        st.sLife[pick] = 13 * SECOND - ((st.twS * 32000) >> 8) * 1;
        for (let b = 0; b < NB; b++) if (st.bSl[b] === pick) st.bSl[b] = -1;
        const r2 = rnd(st);
        const tq = 256 - Math.min(256, st.twS);
        const mean = 24 * SECOND + tq * tq * 1900;
        st.erUs = (mean >> 8) * (154 + ((r2 >>> 8) & 205));
      } else st.erUs = 2 * SECOND;
    } else st.erUs = 2 * SECOND;
  }

  // the flashes die down
  for (let i = 0; i < NF; i++) {
    if (st.fE[i] > 0) {
      st.fE[i] -= ((st.fE[i] * us) / (st.fR[i] > 6 ? 1600000 : 500000)) | 0;
      st.fE[i] -= (us >> 9);
      if (st.fE[i] < 6) st.fE[i] = 0;
    }
  }

  // the rain: knots leave the top of a thread and run down a leg
  const hot = st.heatS;
  const kq = st.rainS; // 0..256
  let rateMilli = kq < 128 ? (kq * 1400) >> 7 : 1400 + (((kq - 128) * 4200) >> 7);
  rateMilli = (rateMilli * (256 - ((hot * 170) >> 8))) >> 8;
  st.bAcc += Math.imul(us >> 4, rateMilli);
  const need = 1000 * (SECOND >> 4);
  if (st.bAcc >= need) {
    st.bAcc -= need;
    if (st.bAcc > need) st.bAcc = 0;
    let slot = -1, tries = 0;
    const r = rnd(st);
    while (tries < NA) {
      const i = (tries + (r >>> 10)) % NA;
      if (st.sMode[i] === 1 && st.sG[i] > 140) { slot = i; break; }
      tries++;
    }
    if (slot >= 0) {
      for (let b = 0; b < NB; b++) {
        if (st.bSl[b] < 0) {
          st.bSl[b] = slot;
          st.bTh[b] = (r >>> 4) % st.sNt[slot];
          st.bPos[b] = 24000 + (((r >>> 12) & 0xff) * 70);
          st.bVel[b] = ((r >>> 20) & 0x3ff) * 3 - 1500;
          st.bG[b] = 256;
          break;
        }
      }
    }
  }
  for (let b = 0; b < NB; b++) {
    const sl = st.bSl[b];
    if (sl < 0) continue;
    if (st.sMode[sl] !== 1) { st.bSl[b] = -1; continue; }
    const idx = (st.bPos[b] >> 5) & 4095;
    const cosv = SIN[(idx + 1024) & 4095];
    const hq = Math.max(160, st.dH[sl]);
    const acc = -((cosv * ((4672000 / hq) | 0)) >> 14);
    let v = st.bVel[b] + (((acc * us) / SECOND) | 0);
    v -= ((v >> 8) * us) / 7812 | 0;
    v = clampi(v, -42000, 42000);
    st.bVel[b] = v;
    st.bPos[b] += (((v >> 4) * us) / 62500) | 0;
    if (st.bPos[b] < 500 || st.bPos[b] > 65036) {
      const right = st.bPos[b] < 32768;
      addFlash(st, right ? st.dX[sl] + st.dAR[sl] : st.dX[sl] - st.dAL[sl], (420 * st.sG[sl]) >> 8, 4);
      st.bSl[b] = -1;
    }
  }
  derive(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  if (!st.ready) {
    st.ready = 1;
    st.spanS = Math.floor((v0 + 1) * 128 + 0.5);
    st.twS = Math.floor(v1 * 64 + 0.5);
    st.rainS = Math.floor((v2 + 1) * 128 + 0.5);
    st.heatS = Math.floor(v3 * 256 + 0.5);
    // the first twenty seconds are lived before the first frame, so it opens on arches that have grown
    for (let i = 0; i < NA; i++) { st.sMode[i] = 0; st.sWait[i] = 0; }
    for (let k = 0; k < 600; k++) step(st, 33333, v0, v1, v2, v3);
  }
  const us = Math.min(66666, Math.round(dt * 1e6));
  step(st, us, v0, v1, v2, v3);
  const hq = (st.heatS * 64 + 128) >> 8;
  if (hq !== st.hq) { st.hq = hq; buildPal(st.PAL, hq); }
  params.st = st;
}

// ---------------------------------------------------------------- drawing
function splatX(E, y, xq, v) {
  if (y < 0 || y >= H) return;
  const c = (xq + 8) >> 4;
  const d = xq - (c << 4) + 8;
  const w0 = QW0[d], w1 = QW1[d], w2 = QW2[d];
  const base = y * W + c;
  if (c - 1 >= 0 && c - 1 < W) E[base - 1] += (v * w0) >> 8;
  if (c >= 0 && c < W) E[base] += (v * w1) >> 8;
  if (c + 1 >= 0 && c + 1 < W) E[base + 1] += (v * w2) >> 8;
}

function splatY(E, x, yq, v) {
  if (x < 0 || x >= W) return;
  const c = (yq + 8) >> 4;
  const d = yq - (c << 4) + 8;
  const w0 = QW0[d], w1 = QW1[d], w2 = QW2[d];
  if (c - 1 >= 0 && c - 1 < H) E[(c - 1) * W + x] += (v * w0) >> 8;
  if (c >= 0 && c < H) E[c * W + x] += (v * w1) >> 8;
  if (c + 1 >= 0 && c + 1 < H) E[(c + 1) * W + x] += (v * w2) >> 8;
}

function splat2(E, xq, yq, v) {
  const cx = (xq + 8) >> 4, dx = xq - (cx << 4) + 8;
  const cy = (yq + 8) >> 4, dy = yq - (cy << 4) + 8;
  const wx = [QW0[dx], QW1[dx], QW2[dx]], wy = [QW0[dy], QW1[dy], QW2[dy]];
  for (let j = 0; j < 3; j++) {
    const y = cy - 1 + j;
    if (y < 0 || y >= H) continue;
    const vy = (v * wy[j]) >> 8;
    for (let i = 0; i < 3; i++) {
      const x = cx - 1 + i;
      if (x < 0 || x >= W) continue;
      E[y * W + x] += (vy * wx[i]) >> 8;
    }
  }
}

// one thread of an arch: one half after the other, steep part by rows, shallow part by columns
function drawThread(st, xc, yb, aL, aR, Hh, am, turn, tph, g, fph) {
  const E = st.E;
  for (let side = 1; side >= -1; side -= 2) {
    let aa = side > 0 ? aR : aL;
    if (aa < 24) aa = 24;
    const dd = isqrt(aa * aa + Hh * Hh);
    const ust = clampi((255 * Hh / dd) | 0, 1, 255);
    const cst = clampi((255 * aa / dd) | 0, 1, 255);
    // steep part, a sample to every row
    for (let y = yb >> 4; y >= 0; y--) {
      const dyq = yb - (y << 4);
      if (dyq < 0) continue;
      if (dyq > Hh) break;
      const ui = Math.min(255, (dyq * 255 / Hh) | 0);
      if (ui > ust) break;
      const sg = SIGU[ui];
      const xo = (aa * SQ[ui]) >> 8;
      const psi = (((side > 0 ? sg : 512 - sg) * turn >> 2) + tph) & 4095;
      const o = (am * SIN[psi]) >> 14;
      const xs = xc + side * (xo + o);
      const fl = 200 + (SIN[(((sg << 4) + fph) & 4095)] >> 7);
      const v = (((BRT[sg] * fl) >> 8) * g) >> 8;
      splatX(E, y, xs, v);
    }
    // shallow part, a sample to every column
    let X = side > 0 ? (xc + 15) >> 4 : (xc - 1) >> 4;
    for (; X >= 0 && X < W; X += side) {
      const dxq = side > 0 ? (X << 4) - xc : xc - (X << 4);
      if (dxq < 0) continue;
      if (dxq > aa) break;
      const ci = (dxq * 255 / aa) | 0;
      if (ci > cst) continue;
      const sg = SIGC[ci];
      const yq = yb - ((Hh * SQ[ci]) >> 8);
      const psi = (((side > 0 ? sg : 512 - sg) * turn >> 2) + tph) & 4095;
      const o = (am * SIN[psi]) >> 14;
      const fl = 200 + (SIN[(((sg << 4) + fph) & 4095)] >> 7);
      const v = (((BRT[sg] * fl) >> 8) * g) >> 8;
      splatY(E, X, yq - o, v);
    }
  }
}

function beadXY(st, sl, thr, pos, out) {
  const tj = st.sSp[sl * NT + thr];
  const idx = (pos >> 5) & 4095;
  const sn = SIN[idx], cs = SIN[(idx + 1024) & 4095];
  const right = idx < 1024;
  const a = right ? st.dAR[sl] : st.dAL[sl];
  const aj = a + ((tj * st.spread) >> 8);
  const hj = (st.dH[sl] * (256 + ((tj * 70) >> 8))) >> 8;
  const sg = right ? idx >> 2 : (2047 - idx) >> 2;
  const psi = ((((right ? sg : 512 - sg) * st.dTn[sl]) >> 2) + st.sPh[sl * NT + thr] + (st.p[1] >>> 20)) & 4095;
  const o = (st.dTw[sl] * SIN[psi]) >> 14;
  out[0] = st.dX[sl] + ((aj * cs) >> 14) + ((o * cs) >> 14);
  out[1] = st.dY[sl] - ((hj * sn) >> 14) - ((o * sn) >> 14);
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const E = st.E, PAL = st.PAL;
  E.fill(0);
  const p = st.p;

  // the disc, the haze and the fringe, a column at a time
  const ox1 = (p[2] >>> 21) & 63, oy1 = (p[3] >>> 22) & 63;
  const ox2 = 63 - ((p[3] >>> 21) & 63), oy2 = (p[2] >>> 23) & 63;
  const ts = p[4];
  for (let x = 0; x < W; x++) {
    const lr = LIMB[x] >> 4;
    for (let y = lr + 1; y < H; y++) {
      const d = y - lr;
      const n1 = NET[((y + oy1) & 63) * 64 + ((x + ox1) & 63)];
      const n2 = NET[((y * 2 + oy2) & 63) * 64 + ((x * 2 + ox2) & 63)];
      let v = (n1 * 160 + n2 * 96) >> 8; // 0..255
      v = 100 + ((((v * v) >> 8) * 260) >> 8);
      const dk = 256 - Math.min(d * 6, 120);
      // bright patches drift over the disc on two slow waves that never line up
      const wv = 256 + ((SIN[(x * 56 + y * 24 + (p[2] >>> 19)) & 4095] * 80) >> 14) + ((SIN[(x * 30 - y * 40 + (p[3] >>> 18)) & 4095] * 60) >> 14);
      E[y * W + x] = (((((v * dk) >> 8) * st.discK) >> 8) * wv) >> 8;
    }
    for (let i = 1; i < 32; i++) {
      const y = lr - i;
      if (y < 0) break;
      E[y * W + x] += (HAZE[i] * st.hazeK) >> 9;
    }
  }
  // the spicules, a pair of columns each
  for (let gi = 0; gi < 32; gi++) {
    const ph = (((ts >>> 10) * SPR[gi]) / 977 | 0) + SPO[gi]; // 256 to a turn
    const prof = SPP[ph & 255];
    const hs = ((SPH[gi] * st.spK) >> 8) * prof >> 8;
    for (let c = 0; c < 2; c++) {
      const x = gi * 2 + c;
      const lr = LIMB[x] >> 4;
      for (let i = 0; i <= hs; i++) {
        const y = lr - i;
        if (y < 0) break;
        const f0 = hs > 0 ? 255 - ((i * 255 / (hs + 1)) | 0) : 255;
        const f = (f0 * f0) >> 8;
        const v = (f * (c === 0 ? 4 : 3) * (90 + (SPO[gi] >> 3))) >> 9;
        E[y * W + x] += v;
      }
    }
  }
  // the glow at a foot of every standing arch
  for (let i = 0; i < NA; i++) {
    if (st.dG[i] <= 0) continue;
    const g = st.dG[i];
    for (let f = 0; f < 2; f++) {
      const fx = (st.dX[i] + (f ? st.dAR[i] : -st.dAL[i]) + 8) >> 4;
      const fy = st.dY[i] >> 4;
      for (let dy = -6; dy <= 3; dy++) {
        const y = fy + dy;
        if (y < 0 || y >= H) continue;
        for (let dx = -9; dx <= 9; dx++) {
          const x = fx + dx;
          if (x < 0 || x >= W) continue;
          const q = (dx * dx + 4 * dy * dy) >> 2;
          if (q >= 64) continue;
          E[y * W + x] += (PLG[q] * g * 30) >> 14;
        }
      }
    }
  }
  // the threads
  for (let i = 0; i < NA; i++) {
    if (st.dG[i] <= 0) continue;
    const nt = st.dNt[i];
    for (let j = 0; j < nt; j++) {
      const tj = st.sSp[i * NT + j];
      const aj = (a0) => a0 + ((tj * st.spread) >> 8);
      const hj = (st.dH[i] * (256 + ((tj * 70) >> 8))) >> 8;
      const gt = (st.sGt[i * NT + j] * st.dG[i]) >> 8;
      const gg = (((gt * st.gainK) >> 8) * st.thrK) >> 7;
      const tph = (st.sPh[i * NT + j] + (p[1] >>> 20)) & 4095;
      const fph = (p[0] >>> 20) + st.sPh[i * NT + j] * 3;
      drawThread(st, st.dX[i], st.dY[i], aj(st.dAL[i]), aj(st.dAR[i]), Math.max(hj, 96), st.dTw[i], st.dTn[i], tph, gg, fph);
    }
  }
  // the rain
  const xy = [0, 0];
  for (let b = 0; b < NB; b++) {
    const sl = st.bSl[b];
    if (sl < 0) continue;
    const g = (st.dG[sl] * st.gainK) >> 8;
    beadXY(st, sl, st.bTh[b], st.bPos[b], xy);
    splat2(E, xy[0], xy[1], (g * 1400) >> 8);
    const sgn = st.bVel[b] > 0 ? -1 : 1;
    const sp = Math.min(60, Math.abs(st.bVel[b]) >> 7);
    for (let k = 1; k <= 4; k++) {
      beadXY(st, sl, st.bTh[b], st.bPos[b] + sgn * k * (sp * 16 + 90) * 1, xy);
      splat2(E, xy[0], xy[1], (g * (700 >> k)) >> 8);
    }
  }
  // the flashes along the limb
  for (let k = 0; k < NF; k++) {
    const e = st.fE[k];
    if (e <= 0) continue;
    const fx = (st.fX[k] + 8) >> 4;
    const rad = st.fR[k] > 6 ? 20 : 11;
    for (let dy = -2; dy <= 2; dy++) {
      const wy = dy === 0 ? 256 : Math.abs(dy) === 1 ? 150 : 50;
      for (let dx = -rad; dx <= rad; dx++) {
        const x = fx + dx;
        if (x < 0 || x >= W) continue;
        const y = (LIMB[x] >> 4) + dy - 1;
        if (y < 0 || y >= H) continue;
        const dd = Math.abs(dx) * (st.fR[k] > 6 ? 1 : 2);
        E[y * W + x] += (((FLH[Math.min(23, dd)] * e) >> 8) * wy) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let e = E[y * W + x];
      if (e > 1023) e = 1023;
      const f = e * 3;
      display.setPixel(x, y, PAL[f], PAL[f + 1], PAL[f + 2]);
    }
}
