// ===== Patternflow pattern =====
// Title:   Bargello
// Family:  bargello
// Idea:    Columns of upright wool stitches step a few rows up or down from one column to the next to make a stepped zigzag, and the zigzag is stitched again and again in the next shade of a dye lot, so nested flames scroll down an endless tapestry while their steepness, peak count and stitch length drift and never come back.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bargello, or Florentine flame stitch, Italian needlework (seventeenth century, year from memory); the endless scroll, the drifting zigzag and the drawing original, pattern round 333
// Round:   333
// ===============================
// @matrix 64x128
// @knobs Rise=2..3.8, Peaks=1..6, Stitch=-2..6, Dye=0..3
//
// Knob 1: Rise. How far each column steps from its neighbour, in rows for a six-row stitch (it grows and shrinks with the stitch, so the flame keeps its shape when Stitch changes). At 2, the opening, a column steps a third of a stitch and the flames are a gentle swell; at 3.8 each step is more than half a stitch and the flames are steep, cut into blocks. The step drifts about 24 percent either way on a clock of its own.
// Knob 2: Peaks. How many zigzag peaks cross the width: 1 is a single broad Hungarian point, 2 at the opening is a pair of flames, 6 is a ripple of small ones. It moves in fractions, so a flame is squeezed in or out at the edge as it turns, and it drifts about a third of a peak either way.
// Knob 3: Stitch. How many rows a stitch is longer or shorter than six, thread gap included. At -2 a stitch is four rows, three lit and a gap, dotted wool and 32 bands of flame down the panel; at 0, the opening, it is six rows, five lit; at 6 it is twelve rows, a long satin run and fewer, broader flames. Each repeat of the zigzag is one stitch tall and takes the next shade of the dye lot.
// Knob 4: Dye. Which dye lot the wool comes from, and how far one lot has faded into the next. 0, the opening at 0.06, is night blue through teal to sea-foam; 1 is bottle green through olive to ivory; 2 is deep wine through coral and amber to pale gold; 3 is indigo through orchid and rose to cream. Between two whole numbers the lots are blended stop by stop, eased so that each lot holds for a while before it fades.
//
// The picture. Twenty-two columns of stitches, three LEDs wide (the two at the edges two), each stitch an upright block with a darker top, a brighter core, a slightly darker bottom and a one-LED thread gap under it, and darker LEDs at the sides, the right one more, so the columns part. A column's stitches are the same run in every column, shifted up or down by that column's step along a triangle wave across the width, so the thread gaps of neighbouring columns stagger and the shades lie along the zigzag. The shade belongs to the repeat a stitch is in: the dye lot is a ping-pong of 128 steps (dark to pale and back), a repeat moves 13 steps along it, and three slow waves bend that rate over 120, 50 and 23 repeats so the skeins run uneven.
//
// The drift. The work scrolls down about 3 rows a second, as if new rows were being stitched at the top, and the scroll speeds up and slows down between 2 and 4 rows a second. Six clocks of 35, 48, 59, 68, 75 and 105 s run the zigzag: its sideways position (two of them), its steepness, its peak count, the stitch length and the scroll speed take one each. The flames lean, sharpen and soften, and the colour sequence of the repeats does not come round within 2048 repeats, so the picture does not return.
//
// The device twin, bargello.h, draws the same frames. Everything after setup() is integer arithmetic on tables built at load (a 1024-step sine, the repeat shades and the dye lot with its twelve stitch shadings), the clocks count microseconds, and a LED costs one add to its column's stitch coordinate, one or two compares for the row of the stitch and one table read for the shade.

const W = 64;
const H = 128;
const NC = 22; // columns of stitches
const DS = 13; // steps along the dye lot a repeat moves, on average
const LOT_STOPS = 8;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// four dye lots of eight stops each, dark to light
const LOTS = new Int32Array([
  // night blue, teal, sea-foam
  14, 26, 96, 8, 52, 128, 4, 80, 144, 8, 130, 156, 34, 178, 160, 100, 218, 170, 184, 242, 200, 232, 255, 228,
  // bottle green, olive, ivory
  6, 44, 34, 12, 86, 52, 40, 130, 62, 108, 164, 54, 190, 186, 62, 232, 210, 100, 246, 232, 160, 252, 246, 210,
  // deep wine, coral, amber, pale gold
  70, 8, 46, 128, 16, 58, 200, 40, 60, 240, 92, 72, 252, 152, 56, 255, 202, 88, 255, 232, 150, 255, 246, 208,
  // indigo, orchid, rose, cream
  26, 10, 78, 78, 28, 150, 150, 40, 164, 224, 76, 150, 252, 126, 132, 255, 176, 140, 255, 214, 170, 255, 238, 214,
]);

// The shade of each repeat by its stitch count k modulo 2048, stored times 3: DS steps along the dye lot a
// repeat, bent by three slow waves (over 120, 50 and 23 repeats) so the skeins run uneven and the sequence
// does not come round within 2048 repeats, half an hour or more of scroll. 2048 divides the 65536 the
// stitch count wraps at, and DS * 2048 is a whole number of laps of the 128 steps.
const SHADE = new Uint16Array(2048);
for (let k = 0; k < 2048; k++) {
  const a = (60 * SIN[((k * 17) & 2047) >> 1]) >> 14;
  const b = (30 * SIN[((k * 41 + 500) & 2047) >> 1]) >> 14;
  const c = (14 * SIN[((k * 89 + 1300) & 2047) >> 1]) >> 14;
  SHADE[k] = ((k * DS + a + b + c) & 127) * 3;
}

// brightness of a stitch in Q8 by row (gap, top end, core, bottom end) and by LED across the column (left, middle, right)
const ROWF = [46, 208, 256, 236];
const COLF = [236, 256, 204];
const FAC = new Int32Array(12);
for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) FAC[r * 3 + c] = (ROWF[r] * COLF[c]) >> 8;

// the dye lot as the panel draws it, 12 stitch shadings x 128 steps x rgb, is built into palf
function buildLot(palf, dyeQ) {
  const BASE = new Int32Array(128 * 3);
  const STOP = new Int32Array(LOT_STOPS * 3);
  const lo = Math.min(2, dyeQ >> 8);
  const f0 = dyeQ - lo * 256;
  const fr = (f0 * f0 * (768 - 2 * f0)) >> 16; // eased, so each lot holds for a while before it fades
  for (let i = 0; i < LOT_STOPS * 3; i++) {
    const a = LOTS[lo * 24 + i], b = LOTS[(lo + 1) * 24 + i];
    STOP[i] = a + (((b - a) * fr) >> 8);
  }
  for (let i = 0; i < 128; i++) {
    const p = i < 64 ? i : 127 - i;
    const pos = p * 7;
    const seg = Math.min(6, (pos / 63) | 0);
    const f = pos - seg * 63;
    for (let c = 0; c < 3; c++) {
      const a = STOP[seg * 3 + c], b = STOP[seg * 3 + 3 + c];
      BASE[i * 3 + c] = a + (((b - a) * f) / 63 | 0);
    }
  }
  for (let cls = 0; cls < 12; cls++)
    for (let i = 0; i < 128 * 3; i++) palf[cls * 384 + i] = (BASE[i] * FAC[cls]) >> 8;
}

function newState() {
  return {
    dyeQ: -1,
    palf: new Uint8Array(12 * 128 * 3),
    // 32-bit clocks, a turn each in 48, 68, 35, 59, 75 and 105 s
    c1: 0x2545f491, c2: 0x4f6cdd1d, c3: 0x1b873593, c4: 0x7a3c19e5, c5: 0x5851f42d, c6: 0x3c6ef372,
    scroll: 0,
    mq: 16384,
    base: new Uint32Array(W),
    xcls: new Uint8Array(W),
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [2, 2, 0, 0.06];
  const rise = kv[0] < 2 ? 2 : kv[0] > 3.8 ? 3.8 : kv[0];
  const peaks = kv[1] < 1 ? 1 : kv[1] > 6 ? 6 : kv[1];
  const stitch = 6 + (kv[2] < -2 ? -2 : kv[2] > 6 ? 6 : kv[2]); // rows
  const dye = kv[3] < 0 ? 0 : kv[3] > 3 ? 3 : kv[3];

  const dyeQ = Math.floor(dye * 256);
  if (dyeQ !== st.dyeQ) {
    buildLot(st.palf, dyeQ);
    st.dyeQ = dyeQ;
  }

  const us = Math.round(dt * 1e6);
  st.c1 = (st.c1 + Math.imul(us, 90)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 63)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 121)) >>> 0;
  st.c4 = (st.c4 + Math.imul(us, 73)) >>> 0;
  st.c5 = (st.c5 + Math.imul(us, 57)) >>> 0;
  st.c6 = (st.c6 + Math.imul(us, 41)) >>> 0;

  // this frame's zigzag: steepness (Q8 rows a column for a six-row stitch), peaks (Q8) and sideways position (Q16 of a period)
  let riseQ = (Math.floor(rise * 256) * (16384 + ((4000 * SIN[st.c3 >>> 22]) >> 14))) >> 14;
  riseQ = riseQ > 1075 ? 1075 : riseQ;
  let peaksQ = Math.floor(peaks * 256) + ((90 * SIN[st.c4 >>> 22]) >> 14);
  peaksQ = peaksQ < 205 ? 205 : peaksQ;
  const ph = ((19600 * SIN[st.c1 >>> 22]) >> 14) + ((7800 * SIN[st.c2 >>> 22]) >> 14);
  const du = ((peaksQ * 65536) / (2 * NC * 256)) | 0;
  const K = ((riseQ * NC * 256) / (peaksQ * 6)) | 0; // stitches a period, Q8
  const mean = (16384 * K) >> 8; // the triangle's mean height, Q16 stitches

  // stitch length (Q8 rows) and the scroll, in stitches (Q16)
  let lenQ = (Math.floor(stitch * 256) * (16384 + ((1600 * SIN[st.c5 >>> 22]) >> 14))) >> 14;
  lenQ = lenQ < 768 ? 768 : lenQ;
  const mq = ((65536 * 256) / lenQ) | 0; // a row in stitches, Q16
  st.mq = mq;
  const rateQ = 768 + ((256 * SIN[st.c6 >>> 22]) >> 14); // rows a second, Q8
  st.scroll = (st.scroll - Math.floor((us * rateQ * mq) / 256000000)) >>> 0;

  // each LED column's start on the stitch coordinate: the column's step up the zigzag, in stitches, and the scroll
  const base = st.base, xcls = st.xcls;
  for (let x = 0; x < W; x++) {
    const c = ((x + 1) / 3) | 0;
    const u = ((2 * c - (NC - 1)) * du + ph) & 0xffff;
    const t = u < 32768 ? u : 65535 - u;
    base[x] = (((t * K) >> 8) - mean + st.scroll) >>> 0;
    xcls[x] = (x + 1) % 3;
  }
}

export function draw(display, params) {
  if (!params.st || params.st.dyeQ < 0) update(0, null, params);
  const st = params.st;
  const mq = st.mq, base = st.base, xcls = st.xcls, palf = st.palf;
  const gapAt = 65536 - mq, botAt = 65536 - 2 * mq;

  for (let y = 0; y < H; y++) {
    const ym = Math.imul(y, mq);
    for (let x = 0; x < W; x++) {
      const w = (base[x] + ym) >>> 0;
      const f = w & 0xffff;
      const row = f >= gapAt ? 0 : f < mq ? 1 : f >= botAt ? 3 : 2;
      const k = SHADE[(w >>> 16) & 2047] + (row * 3 + xcls[x]) * 384;
      display.setPixel(x, y, palf[k], palf[k + 1], palf[k + 2]);
    }
  }
}
