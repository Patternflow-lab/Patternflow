// ===== Patternflow pattern =====
// Title:   Paper Shadowbox
// Family:  papercut
// Idea:    A shadow box of three to eight cut-paper sheets, each with smooth organic holes that breathe and drift on slow clocks of its own, lit from the upper left so every sheet shades the ones below it and each cut edge facing the light catches a lighter rim.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 333, after the layered paper-cut light box
// Round:   333
// ===============================
// @matrix 64x128
// @knobs Layers=3..8, Cuts=0.6..3, Gap=0..1, Edge=0..1
//
// Knob 1: Layers. How many sheets are stacked, from 3 (indigo, rose, cream) at the opening to 8 (indigo, teal, blue-violet, violet, rose, coral, amber, cream). Each added sheet takes a share of the view from the others, so at 8 each colour shows as a patch or a band.
// Knob 2: Cuts. How finely the sheets are cut: from 0.6, a few broad openings across the whole panel, to 3, many small ones about ten LED wide. At 2, the opening, the holes are some sixteen LED across.
// Knob 3: Gap. How far apart the sheets stand, 0 to 1. At 0, the opening, they nearly touch: a shadow reaches about 2 LED for each sheet between and the front sheet sways 3 LED against the back one. At 1 a shadow reaches about 5 LED per sheet, the front sheet sways 14 LED, and perspective cuts the near sheets a third larger and the far ones a fifth smaller.
// Knob 4: Edge. The shape of the cut outlines, from round blobs at 0 (0.06 at the opening) to straight-sided facets at 1. The cut fields turn from sine waves into triangle waves and each wave slides along, so the outlines change place as well as shape.
//
// The picture. A dark indigo back sheet is never cut. Over it each sheet is a field made of three waves, thresholded to open and closed. Two of the waves every sheet shares, so the openings of neighbouring sheets run along each other like the lines of a paper contour map, and one is its own. A sheet's waves, its parallax sway and the share of it that stays closed all run on clocks of their own, with periods from 30 s to 4 minutes. Holes widen and shut, rings come apart, a colour that was covered shows again, and the scene does not come back.
//
// The light. It comes from the upper left, so a sheet's shadow falls down and to the right on the sheet below. Shadows are read from the picture of which sheet is in view at each LED: two taps toward the light, one near and one far, which gives the edge its softness. Only the two nearest levels above cast one. A cut edge facing the light, on the lower right of a hole, carries a one LED lighter rim unless it is in shadow. A thin dark frame lies over the lot and shades the top and left of the box.
//
// The device twin, paper-shadowbox.h, draws the same frames. Every wave is a table read and every clock is a 32-bit microsecond integer that wraps by itself. Because the box moves slowly, a frame rebuilds a third of the byte planes and a third of the picture's bands and draws the rest from the last time round. A change of Layers redoes everything in one frame.

const W = 64;
const H = 128;
const N = W * H;
const MAXL = 8;
const FW = 2; // frame width, LED
const BREATH = 80; // how far the share a sheet shows breathes (Q8 of itself)
const TURN = [10000, -12800, 8000]; // how far Edge slides each wave (Q16 phase)
const LEVELS = 24; // shadow depth steps
// how much shadow one tap of a sheet d levels above gives; a sheet further than two levels up casts none
const TAPS = [0, 9, 6];
const FRAMETAP = 6; // the frame's shadow

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// the two waves a cut field is made of: a sine of amplitude 34 and a triangle of amplitude 42 (the same spread
// over the panel), blended by Edge; WO has the field's middle, 128, added
const SINW = new Int32Array(1024);
const TRIW = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  SINW[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 34);
  const t = i < 256 ? i : i < 768 ? 512 - i : i - 1024;
  TRIW[i] = ((t * 42 + (t >= 0 ? 128 : -128)) / 256) | 0;
}

// the sheet colours, back to front, and the sheets each stack uses
const PAL = [
  [24, 20, 78], [12, 118, 128], [66, 62, 168], [126, 66, 176],
  [214, 72, 132], [250, 112, 84], [255, 192, 92], [252, 234, 200],
];
const PICK = [null, null, null, [0, 4, 7], [0, 1, 5, 7], [0, 1, 3, 5, 7], [0, 1, 3, 4, 5, 7], [0, 1, 2, 3, 4, 5, 7], [0, 1, 2, 3, 4, 5, 6, 7]];
const SHADE = [88, 46, 98]; // what a shadow multiplies each channel by (Q8): a tinted dark, not a grey
const FRAME = [9, 6, 24];

// the share of the panel each sheet shows, back to front (percent): the dark far sheets keep more
const SHARE = [
  null, null, null,
  [34, 30, 36], [28, 20, 24, 28], [24, 16, 18, 20, 22], [22, 14, 14, 16, 16, 18],
  [20, 13, 12, 12, 14, 14, 15], [19, 12, 11, 11, 11, 12, 11, 13],
];

// the waves: direction and wave number (Q16 phase a LED at Cuts 1) of each sheet's three, and their clock rates
const KX = new Int32Array(8 * 3);
const KY = new Int32Array(8 * 3);
const RATE = new Int32Array(32);
for (let j = 1; j < MAXL; j++) {
  for (let k = 0; k < 3; k++) {
    let th, kk;
    if (k === 0) { th = 100; kk = 1010; }
    else if (k === 1) { th = 400; kk = 1337; }
    else { th = (j * 377 + 211) & 1023; kk = 1150 + ((j * 5) % 7) * 90; }
    KX[j * 3 + k] = (SIN[(th + 256) & 1023] * kk) >> 14;
    KY[j * 3 + k] = (SIN[th] * kk) >> 14;
    let r;
    if (k === 0) r = 92 + (((j * 5) % 7) - 3) * 4;
    else if (k === 1) r = -(75 + (((j * 3) % 5) - 2) * 4);
    else r = (j & 1 ? 1 : -1) * (100 + ((j * 11) % 17));
    RATE[(j - 1) * 3 + k] = r;
  }
  RATE[21 + j - 1] = 70 + ((j * 13) % 19); // the share a sheet keeps closed breathes
}
RATE[28] = 105; RATE[29] = 66; RATE[30] = 83; RATE[31] = 48; // the sway of the whole stack

function newState() {
  const ph = new Uint32Array(32);
  for (let i = 0; i < 32; i++) ph[i] = Math.imul(i + 1, 0x9e3779b1) >>> 0;
  for (let j = 1; j < MAXL; j++) {
    ph[(j - 1) * 3] = (0x2545f491 + Math.imul(j, 0x0c000000)) >>> 0;
    ph[(j - 1) * 3 + 1] = (0x6a09e667 + Math.imul(j, 0x0d000000)) >>> 0;
  }
  return {
    ph, L: 0, cutsQ: 0, gapQ: 0, edgeQ: 0, builtWave: -1, builtL: 0, pL: 0, sl: 0,
    wv: new Int16Array(1024), wo: new Int16Array(1024), vp: new Uint8Array(N), hist: new Int32Array(256), free: new Int32Array(512), want: new Int32Array(8),
    pl: new Uint8Array((MAXL - 1) * N),
    thr: new Int32Array(8), sx: new Int32Array(24), sy: new Int32Array(24), bs: new Int32Array(24),
    oax: new Int32Array(9), oay: new Int32Array(9), obx: new Int32Array(9), oby: new Int32Array(9),
    col: new Uint8Array(16 * 8 * LEVELS * 3), rim: new Uint8Array(16 * 8 * 3),
    rgb: new Uint8Array(N * 3),
  };
}

// a different blend of the two waves
function buildWave(st, e) {
  const wv = st.wv, wo = st.wo;
  for (let i = 0; i < 1024; i++) {
    const v = (SINW[i] * (256 - e) + TRIW[i] * e + 128) >> 8;
    wv[i] = v;
    wo[i] = v + 128;
  }
}

function buildColours(st, L) {
  const pick = PICK[L];
  for (let band = 0; band < 16; band++) {
    const gain = 270 - Math.floor((band * 40) / 15); // lighter at the top
    for (let j = 0; j < L; j++) {
      const pc = PAL[pick[j]];
      for (let c = 0; c < 3; c++) {
        let b = (pc[c] * gain) >> 8;
        if (b > 255) b = 255;
        const d = (b * SHADE[c]) >> 8;
        for (let s = 0; s < LEVELS; s++) st.col[(((band * 8 + j) * LEVELS) + s) * 3 + c] = b + (((d - b) * s) / 23 | 0);
        st.rim[(band * 8 + j) * 3 + c] = b + (((255 - b) * 150) >> 8);
      }
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 2, 0, 0.06];
  let L = Math.floor(kv[0] + 0.5);
  L = L < 3 ? 3 : L > MAXL ? MAXL : L;
  const cuts = kv[1] < 0.6 ? 0.6 : kv[1] > 3 ? 3 : kv[1];
  const gap = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const edge = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.L = L;
  st.cutsQ = Math.floor(cuts * 256);
  st.gapQ = Math.floor(gap * 256);
  st.edgeQ = Math.floor(edge * 256);

  const us = Math.round(dt * 1e6);
  for (let i = 0; i < 32; i++) st.ph[i] = (st.ph[i] + Math.imul(us, RATE[i])) >>> 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.L) update(0, null, params);
  const st = params.st;
  const L = st.L, cutsQ = st.cutsQ, gapQ = st.gapQ, edgeQ = st.edgeQ;
  if (st.builtWave !== st.edgeQ) {
    buildWave(st, st.edgeQ);
    st.builtWave = st.edgeQ;
  }
  if (st.builtL !== L) {
    buildColours(st, L);
    st.builtL = L;
  }
  const ph = st.ph, thr = st.thr, sx = st.sx, sy = st.sy, bs = st.bs, pl = st.pl;
  const wv = st.wv, wo = st.wo;

  // Nothing moves faster than about 2 LED a second (the front sheet at Gap 1), so a frame refreshes a third of the
  // work and reuses the rest: sheet j's plane every third frame, and of the 16 bands of eight rows the third that
  // comes round (the sheet in view, the shadows, the colours). A change of Layers redoes it all at once.
  const full = st.pL !== L;
  st.pL = L;
  const sl = st.sl;
  st.sl = sl === 2 ? 0 : sl + 1;

  // the sway of the whole stack, in LED (Q8) for the sheet nearest the eye
  const cx = (SIN[ph[28] >>> 22] * 5 + SIN[ph[29] >>> 22] * 3) >> 3;
  const cy = (SIN[ph[30] >>> 22] * 5 + SIN[ph[31] >>> 22] * 3) >> 3;
  const amp = 768 + ((gapQ * 2816) >> 8);
  const swayX = (cx * amp) >> 14;
  const swayY = (cy * amp) >> 14;

  for (let j = 1; j < L; j++) {
    const zq = ((j * 256) / (L - 1)) | 0; // 0 at the back, 256 at the front
    const persp = 256 + ((gapQ * (128 - zq)) >> 9);
    const scale = (cutsQ * persp) >> 8;
    const shX = (swayX * zq) >> 8;
    const shY = (swayY * zq) >> 8;
    for (let k = 0; k < 3; k++) {
      const t = j * 3 + k;
      const stx = (KX[t] * scale) >> 8;
      const sty = (KY[t] * scale) >> 8;
      sx[t] = stx;
      sy[t] = sty;
      bs[t] = (ph[(j - 1) * 3 + k] >>> 16) - ((stx * shX + sty * shY) >> 8) - stx * 32 - sty * 64 + ((edgeQ * TURN[k]) >> 8);
    }
  }

  // each sheet's cut field, in a byte plane. Only every other LED of every other row is worked out from the
  // waves; the ones between are the mean of their neighbours, which the smooth field cannot tell apart
  for (let j = 1; j < L; j++) {
    if (!full && (j + sl) % 3) continue;
    const t = j * 3;
    const sx0 = sx[t] * 2, sx1 = sx[t + 1] * 2, sx2 = sx[t + 2] * 2;
    const sy0 = sy[t] * 2, sy1 = sy[t + 1] * 2, sy2 = sy[t + 2] * 2;
    let r0 = bs[t], r1 = bs[t + 1], r2 = bs[t + 2];
    const o = (j - 1) * N;
    for (let y = 0; y < H; y += 2) {
      let p0 = r0, p1 = r1, p2 = r2;
      let q = o + y * W;
      for (let x = 0; x < W; x += 2) {
        pl[q] = wo[(p0 >> 6) & 1023] + wv[(p1 >> 6) & 1023] + wv[(p2 >> 6) & 1023];
        q += 2;
        p0 += sx0; p1 += sx1; p2 += sx2;
      }
      q = o + y * W;
      for (let x = 1; x < W - 1; x += 2) pl[q + x] = (pl[q + x - 1] + pl[q + x + 1] + 1) >> 1;
      pl[q + W - 1] = pl[q + W - 2];
      r0 += sy0; r1 += sy1; r2 += sy2;
    }
    for (let y = 1; y < H - 1; y += 2) {
      const q = o + y * W;
      for (let x = 0; x < W; x++) pl[q + x] = (pl[q - W + x] + pl[q + W + x] + 1) >> 1;
    }
    for (let x = 0; x < W; x++) pl[o + (H - 1) * W + x] = pl[o + (H - 2) * W + x];
  }

  // each sheet's cut level. From the top down, a sheet is cut at the field value that makes it show the share it
  // is due (breathing) of 512 sample points, out of the ones the sheets above leave free
  {
    const hist = st.hist, free = st.free;
    let total = 0;
    const want = st.want;
    for (let j = 0; j < L; j++) {
      const sh = SHARE[L][j];
      want[j] = sh + ((sh * ((SIN[ph[21 + (j > 0 ? j - 1 : 0)] >>> 22] * BREATH) >> 14)) >> 8);
      total += want[j];
    }
    let nfree = 512;
    for (let i = 0; i < 512; i++) free[i] = (2 + 4 * (i >> 4)) * W + 2 + 4 * (i & 15);
    for (let j = L - 1; j >= 1; j--) {
      let n = ((want[j] * 512) / total) | 0;
      n = n < 1 ? 1 : n;
      const o = (j - 1) * N;
      hist.fill(0);
      for (let i = 0; i < nfree; i++) hist[pl[o + free[i]]]++;
      let cum = 0;
      let b = 0;
      while (b < 255 && cum + hist[b] < n) cum += hist[b++];
      thr[j] = b + 1;
      let m = 0;
      for (let i = 0; i < nfree; i++) if (pl[o + free[i]] > b) free[m++] = free[i];
      nfree = m;
    }
  }

  // the sheet in view at every LED: the top-most one that is closed there. It is looked for at every other LED of
  // every other row; the ones between take the sheet their neighbours share, and look for it only where those differ
  const vp = st.vp;
  const scan = (i) => {
    for (let j = L - 1; j >= 1; j--) if (pl[(j - 1) * N + i] < thr[j]) return j;
    return 0;
  };
  for (let b = 0; b < 16; b++) {
    if (!full && b % 3 !== sl) continue;
    for (let y = b * 8; y < b * 8 + 8; y += 2) for (let x = 0; x < W; x += 2) vp[y * W + x] = scan(y * W + x);
  }
  for (let b = 0; b < 16; b++) {
    if (!full && b % 3 !== sl) continue;
    for (let y = b * 8; y < b * 8 + 8; y++) {
      for (let x = (y & 1) ? 0 : 1; x < W; x += (y & 1) ? 1 : 2) {
        const i = y * W + x;
        let v;
        if (y & 1) {
          if (y === H - 1) v = scan(i);
          else if (!(x & 1)) v = vp[i - W] === vp[i + W] ? vp[i - W] : scan(i);
          else if (x === W - 1) v = scan(i);
          else {
            const u = vp[i - W - 1];
            v = u === vp[i - W + 1] && u === vp[i + W - 1] && u === vp[i + W + 1] ? u : scan(i);
          }
        } else if (x === W - 1) v = scan(i);
        else v = vp[i - 1] === vp[i + 1] ? vp[i - 1] : scan(i);
        vp[i] = v;
      }
    }
  }

  // where the shadow of a sheet d levels up lands: two taps, toward the light, which is the upper left
  const gp = 486 + ((gapQ * 538) >> 8);
  const oax = st.oax, oay = st.oay, obx = st.obx, oby = st.oby;
  for (let d = 1; d <= 8; d++) {
    const ax = (d * gp * 140) >> 8;
    const ay = (d * gp * 213) >> 8;
    oax[d] = (ax * 179 + 32768) >> 16;
    oay[d] = (ay * 179 + 32768) >> 16;
    obx[d] = (ax * 333 + 32768) >> 16;
    oby[d] = (ay * 333 + 32768) >> 16;
  }

  // the colour of every LED inside the frame, for the bands that come round this frame
  const col = st.col, rim = st.rim, rgb = st.rgb;
  for (let b = 0; b < 16; b++) {
    if (!full && b % 3 !== sl) continue;
    const y0 = b * 8 < FW ? FW : b * 8;
    const y1 = b * 8 + 8 > H - FW ? H - FW : b * 8 + 8;
    for (let y = y0; y < y1; y++) {
      for (let x = FW; x < W - FW; x++) {
        const idx = y * W + x;
        const v = vp[idx];
        // the shadow: where a sheet d levels above is closed a step toward the light, d steps long
        let s = 0;
        for (let d = 1; d <= 2 && v + d < L; d++) {
          let ax = x - oax[d], ay = y - oay[d];
          ax = ax < 0 ? 0 : ax;
          ay = ay < 0 ? 0 : ay;
          let bx = x - obx[d], by = y - oby[d];
          bx = bx < 0 ? 0 : bx;
          by = by < 0 ? 0 : by;
          const top = v + d;
          s += TAPS[d] * ((vp[ay * W + ax] >= top ? 1 : 0) + (vp[by * W + bx] >= top ? 1 : 0));
        }
        {
          const d = L - v;
          if (x - oax[d] < FW || y - oay[d] < FW) s += FRAMETAP;
          if (x - obx[d] < FW || y - oby[d] < FW) s += FRAMETAP;
        }
        s = s > 23 ? 23 : s;
        const o = idx * 3;
        if (s === 0 && (vp[idx - 1] < v || vp[idx - W] < v)) {
          const r = (b * 8 + v) * 3;
          rgb[o] = rim[r]; rgb[o + 1] = rim[r + 1]; rgb[o + 2] = rim[r + 2];
        } else {
          const k = ((b * 8 + v) * LEVELS + s) * 3;
          rgb[o] = col[k]; rgb[o + 1] = col[k + 1]; rgb[o + 2] = col[k + 2];
        }
      }
    }
  }

  for (let y = 0; y < H; y++) {
    const frameRow = y < FW || y >= H - FW;
    for (let x = 0; x < W; x++) {
      if (frameRow || x < FW || x >= W - FW) {
        display.setPixel(x, y, FRAME[0], FRAME[1], FRAME[2]);
        continue;
      }
      const o = (y * W + x) * 3;
      display.setPixel(x, y, rgb[o], rgb[o + 1], rgb[o + 2]);
    }
  }
}
