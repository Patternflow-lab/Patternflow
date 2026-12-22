// ===== Patternflow pattern =====
// Title:   Partial Refresh
// Family:  epaper
// Idea:    An electrophoretic e-paper panel seen close up keeps receiving new abstract pages, and every 2 by 2 LED microcapsule drives its black, white and red pigment toward the new page only so far before the waveform ends, so partial updates leave ghosts of earlier pages layered under the new one until a full refresh flashes the panel dark and light and wipes them.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: electrophoretic ink in microcapsules (Joseph Jacobson and Barrett Comiskey, MIT Media Lab, 1997, year from memory) and the A2, DU, GC16 and GL16 waveform modes of E Ink controllers; the pages, the pigment model and the drawing original, pattern round 338
// Round:   338
// ===============================
// @matrix 64x128
// @knobs Waveform=-2..2, Partials=0..8, Cold=0..1, Drift=0..1
//
// Knob 1: Waveform. The drive scheme, one of five, rounded to the nearest whole value. -2 is A2: the page is cut to black and white with a 4 by 4 ordered dither and driven for 0.11 s, so a partial update moves the pigment only about halfway and the earlier pages stay as grey ghosts. -1 is DU: black and white without dither, cut at the middle grey, driven for 0.24 s to about 75 percent. 0, the opening, is GC16: sixteen greys; every capsule that changes first flicks toward its own negative and back in 0.26 s, then is driven for 0.3 s to 70 to 85 percent. 1 is GL16: sixteen greys driven gently for 0.38 s to about 65 percent with no flicker, so ghosts linger. 2 is the three-pigment panel: black, red and white inks; the changing capsules shake three times, settle in black and white, then the red pigment comes up, sags and comes up again over 1 s. Turning it starts a full refresh at once.
// Knob 2: Partials. How many partial updates come between two full refreshes, rounded. A full refresh drives every capsule to the negative of the old page, to black, to paper white and to the new page (0.11, 0.09, 0.09 and 0.26 s) and leaves no ghost; at 0 every page does it, at 2, the opening, every third page, and at 8 eight partial pages pile their ghosts up before the flash wipes them.
// Knob 3: Cold. The panel's temperature, from warm at 0 (the opening) to cold at 1. Cold pigment is slow: at 1 the drive and shake phases last three times as long, the sweep crosses a line every 48 ms instead of 16, a partial drive reaches 56 percent as far, a flash 91 percent, and the pigment stalls in clouds about four capsules across (up to 47 percent less reach) that wander from page to page, so transitions smear, ghosts thicken and the page goes soft.
// Knob 4: Drift. How far the composition moves between pages. At 0 the shapes travel about 3 capsules a page and each lives 5 to 15 pages; at 0.06, the opening, a little more; toward 1 they leap up to 26 capsules a page and more of them are replaced at random (a quarter of them each page at 0.5), and at 1 every page is a fresh composition.
//
// The pages. A page is drawn on the 32 by 64 capsule grid: a ground that turns from paper to a grey field across a soft line the value noise bends, then eight shapes painted over it in order, each with a role (a light grey field, middle greys, dark shapes, a dark line, an accent, a white cut) and a kind (soft disc, band single or doubled, half ring, blob with a noisy rim, ruled patch). Between pages the shapes travel, turn and bounce off the margins by an amount Drift sets, and a shape whose lifetime runs out is replaced. A new page comes 1.5 to 4 s after the last one began, the wait read from two clocks of 23.7 and 38.0 s, and never before the last waveform has finished.
//
// The pigment. Each capsule holds a lightness 0..255 (where its black and white particles stand) and a red amount 0..255. A waveform is a list of phases; in each, a driven capsule covers only a share of the way to its destination: the phase's reach times the temperature's times its own, which differs by up to 16 percent from capsule to capsule, so ghosts come out mottled. A partial update drives only the capsules whose quantised target changed; one left alone keeps its ghost and takes a sixteenth of each driven neighbour's swing, so edges leave faint halos. The waveform crosses the panel one line of capsules at a time, from one of eight sides and corners picked from the clocks each page. Paper white is (198, 196, 184), the black pigment (26, 26, 30) and the red (176, 42, 38), so a flash never goes brighter than the paper.
//
// The capsules. Every capsule carries a fixed tone offset from an integer hash, and its four LEDs are lit 3 brighter at the top left and 8 darker at the bottom right, so the cell walls show faintly at a 2 LED pitch.
//
// The device twin, partial-refresh.h, draws the same frames: the sine is an integer polynomial, the noise an integer hash, square roots are counted out in integers, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const CW = 32;
const CH = 64;
const NC = CW * CH;
const NS = 8;
const PRIME_STEP = 100000;
const SWEEP_MS = 16; // the waveform crosses a capsule line every 16 ms when warm, 48 when cold

// phase kinds and curves
const NEGOLD = 0, DARK = 1, LIGHT = 2, TARGET = 3, RED = 4, SHAKE = 5;
const EASE = 0, BUMPS = 1, SHIMMY = 2, FLICK = 3;

// waveforms: kind, curve, ms when warm, reach in 1/256
const FULL = [NEGOLD, EASE, 110, 240, DARK, EASE, 90, 244, LIGHT, EASE, 90, 244, TARGET, EASE, 260, 240];
const FULL_RED = [NEGOLD, EASE, 130, 240, DARK, EASE, 110, 244, LIGHT, EASE, 110, 244, TARGET, EASE, 360, 236, RED, SHIMMY, 1000, 224];
const PART = [
  [TARGET, EASE, 110, 140],
  [TARGET, EASE, 240, 208],
  [SHAKE, FLICK, 260, 216, TARGET, EASE, 300, 216],
  [TARGET, EASE, 380, 178],
  [SHAKE, BUMPS, 540, 120, TARGET, EASE, 420, 220, RED, SHIMMY, 1000, 220],
];

// sine in Q14, 1024 steps a turn, from an integer polynomial so both twins agree exactly
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i & 255, quad = i >> 8;
  const xq = (quad & 1 ? 256 - q : q) << 6;
  const x2 = (xq * xq) >> 14;
  let t = (1176 * x2) >> 14;
  t = ((t - 10520) * x2) >> 14;
  t = ((25728 + t) * xq) >> 14;
  SIN[i] = quad & 2 ? -t : t;
}
const SMOOTH = new Int32Array(256);
for (let i = 0; i < 256; i++) SMOOTH[i] = (i * i * (768 - 2 * i)) >> 16;
// the four drive curves, 0..256 over a phase: an ease, three bumps out and back, an
// ease that overshoots and rings, and one bump out and back
const CURVE = new Int32Array(4 * 257);
for (let i = 0; i <= 256; i++) {
  CURVE[i] = (i * i * (768 - 2 * i)) >> 16;
  const b = SIN[(i * 6) & 1023];
  CURVE[257 + i] = (b * b) >> 20;
  CURVE[514 + i] = CURVE[i] + ((SIN[(i * 12) & 1023] * ((150 * (256 - i)) >> 8)) >> 14);
  const f = SIN[(i * 2) & 1023];
  CURVE[771 + i] = (f * f) >> 20;
}
// lightness (with a 32 margin each side for the capsule texture) to colour
const PAPER = [198, 196, 184], INK = [26, 26, 30], REDINK = [176, 42, 38];
const COL = new Uint8Array(320 * 3);
for (let i = 0; i < 320; i++) {
  let v = i < 32 ? 0 : i > 287 ? 255 : i - 32;
  v += (v * (255 - v)) >> 9;
  for (let c = 0; c < 3; c++) COL[i * 3 + c] = INK[c] + (((PAPER[c] - INK[c]) * v) / 255 | 0);
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SUB = [3, -2, -2, -8];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndN = (n) => Math.floor((rnd32() * n) / 4294967296);

function hash3(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + s) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}

// value noise, cells of 8 capsules (128 in Q4), 0..255
function vnoise(x, y, s) {
  const gx = x >> 7, gy = y >> 7;
  const fx = SMOOTH[(x & 127) << 1], fy = SMOOTH[(y & 127) << 1];
  const a = hash3(gx, gy, s), b = hash3(gx + 1, gy, s), c = hash3(gx, gy + 1, s), d = hash3(gx + 1, gy + 1, s);
  const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function newState() {
  const st = {
    primed: false, mode: -1, cls: 0, parts: 2, cold8: 0, drift8: 15, durMul: 256, effMul: 256, effFlash: 256, forceFull: false,
    a: new Uint8Array(NC), ar: new Uint8Array(NC), lv: new Uint8Array(6 * NC), rv: new Uint8Array(6 * NC),
    tgt: new Uint8Array(NC), ink: new Uint8Array(NC), drv: new Uint8Array(NC),
    jit: new Uint8Array(NC), tex: new Int8Array(NC),
    sType: new Int32Array(NS), sTone: new Int32Array(NS), sX: new Int32Array(NS), sY: new Int32Array(NS),
    sVX: new Int32Array(NS), sVY: new Int32Array(NS), sR: new Int32Array(NS), sW: new Int32Array(NS),
    sA: new Int32Array(NS), sVA: new Int32Array(NS), sLife: new Int32Array(NS), sSeed: new Int32Array(NS), sFlag: new Int32Array(NS),
    bgA: 0, bgVA: 0, bgLo: 0, bgHi: 0, bgOff: 0, bgVO: 0, bgNX: 0, bgNY: 0, bgVX: 0, bgVY: 0, bgSeed: 0, bgAmp: 0, bgLife: 0,
    // the waveform under way: phases, their start and length in us, curve, kind and reach
    wave: false, nph: 0, pStart: new Int32Array(5), pDur: new Int32Array(5), pCurve: new Int32Array(5), pKind: new Int32Array(5), pE: new Int32Array(5), pEF: new Int32Array(5),
    full: false, waveT: 0, total: 0, sweep: 0, pageT: 0, idle: 0, interval: 0, nl: 64,
    lin: new Uint8Array(NC), LOA: new Int32Array(80), LCV: new Int32Array(80), LSH: new Int32Array(80),
    sinceFull: 0, pages: 0,
    cA: 0x2545f491, cB: 0x9e3779b9,
  };
  for (let c = 0; c < NC; c++) {
    st.a[c] = 255;
    st.tgt[c] = 255;
    st.jit[c] = 214 + ((hash3(c, 7, 99) * 42) >> 8);
    st.tex[c] = (hash3(c, 3, 41) >> 4) - 8;
  }
  return st;
}

// Each slot keeps a role, painted in this order: a light grey field, a middle
// grey shape, a big dark shape, a dark line (half ring, ruled patch or bar), a
// smaller dark grey accent and a white cut. The kinds each role may take:
// 0 disc, 1 band, 2 half ring, 3 blob, 4 ruled patch.
const ROLE_TYPES = [0, 3, 1, 3, 0, 1, 4, 3, 3, 0, 1, 0, 0, 3, 1, 0, 2, 4, 1, 2, 0, 2, 3, 1, 0, 2, 3, 0, 0, 1, 2, 4];
const ROLE_TONE = [166, 108, 72, 14, 14, 14, 66, 236];
const ROLE_SPAN = [40, 40, 40, 26, 26, 26, 34, 19];

function rebirth(st, i) {
  const k = rndN(4);
  const type = ROLE_TYPES[i * 4 + k];
  st.sType[i] = type;
  st.sTone[i] = ROLE_TONE[i] + rndN(ROLE_SPAN[i]);
  st.sX[i] = 32 + rndN(448);
  st.sY[i] = 64 + rndN(896);
  st.sVX[i] = rndN(65) - 32;
  st.sVY[i] = rndN(65) - 32;
  st.sA[i] = rndN(1024);
  st.sVA[i] = rndN(41) - 20;
  const r = rndN(256);
  const w = rndN(256);
  st.sSeed[i] = rnd32() & 0xffffff;
  st.sLife[i] = 5 + rndN(11);
  st.sFlag[i] = rnd32() >>> 31;
  const dark = i >= 3 && i <= 5;
  switch (type) {
    case 0: st.sR[i] = i >= 5 ? 80 + ((r * 96) >> 8) : 112 + ((r * 192) >> 8); break; // disc, radius 7..19 capsules (5..11 for the small ones)
    case 1: st.sR[i] = dark ? 28 + ((r * 44) >> 8) : 48 + ((r * 80) >> 8); st.sW[i] = 96 + ((w * 128) >> 8); break; // band half width, gap of a doubled band
    case 2: st.sR[i] = 224 + ((r * 544) >> 8); st.sW[i] = 20 + ((w * 24) >> 8); break; // half ring, radius 14..48, half thickness
    case 3: st.sR[i] = i >= 5 ? 96 + ((r * 80) >> 8) : 128 + ((r * 112) >> 8); break; // blob radius
    default: st.sR[i] = 96 + ((r * 128) >> 8); st.sW[i] = 64 + ((w * 48) >> 8); // ruled patch, half width 6..14, line spacing 4..7
  }
}

function rebirthBg(st) {
  st.bgA = rndN(1024);
  st.bgVA = rndN(33) - 16;
  st.bgLo = 88 + rndN(80);
  st.bgHi = 230 + rndN(26);
  st.bgOff = rndN(513) - 256;
  st.bgVO = rndN(41) - 20;
  st.bgNX = rndN(4096);
  st.bgNY = rndN(4096);
  st.bgVX = rndN(41) - 20;
  st.bgVY = rndN(41) - 20;
  st.bgSeed = rnd32() & 0xffffff;
  st.bgAmp = 64 + rndN(96);
  st.bgLife = 8 + rndN(14);
}

// the composition moves on one page
function stepComposition(st) {
  const M = 768 + st.drift8 * 10;
  const reb16 = st.drift8 * st.drift8;
  for (let i = 0; i < NS; i++) {
    st.sLife[i]--;
    const dice = rnd32() >>> 16;
    if (st.sLife[i] <= 0 || dice < reb16) {
      rebirth(st, i);
      continue;
    }
    st.sX[i] += (st.sVX[i] * M) >> 8;
    st.sY[i] += (st.sVY[i] * M) >> 8;
    if ((st.sX[i] < 32 && st.sVX[i] < 0) || (st.sX[i] > 480 && st.sVX[i] > 0)) st.sVX[i] = -st.sVX[i];
    if ((st.sY[i] < 64 && st.sVY[i] < 0) || (st.sY[i] > 960 && st.sVY[i] > 0)) st.sVY[i] = -st.sVY[i];
    st.sA[i] = (st.sA[i] + ((st.sVA[i] * M) >> 8)) & 1023;
  }
  st.bgLife--;
  const dice = rnd32() >>> 16;
  if (st.bgLife <= 0 || dice < reb16) rebirthBg(st);
  else {
    st.bgA = (st.bgA + ((st.bgVA * M) >> 8)) & 1023;
    st.bgOff += (st.bgVO * M) >> 8;
    if ((st.bgOff < -320 && st.bgVO < 0) || (st.bgOff > 320 && st.bgVO > 0)) st.bgVO = -st.bgVO;
    st.bgNX += (st.bgVX * M) >> 8;
    st.bgNY += (st.bgVY * M) >> 8;
  }
}

// one capsule's grey on the page, 0..255; st.cls is the ink of the topmost
// shape that covers it more than half (0 paper, 1 black, 2 red, 3 white cut)
function pageTone(st, cx, cy) {
  st.cls = 0;
  const X = cx * 16 + 8, Y = cy * 16 + 8;
  // the ground: paper on one side of a soft line the noise bends, a grey field on the other
  const ca = SIN[(st.bgA + 256) & 1023], sa = SIN[st.bgA];
  const n0 = vnoise((X + st.bgNX) >> 1, (Y + st.bgNY) >> 1, st.bgSeed) - 128;
  const proj = (((X - 256) * ca + (Y - 512) * sa) >> 14) - st.bgOff + ((n0 * st.bgAmp) >> 8);
  let g = 128 + proj;
  g = g < 0 ? 0 : g > 255 ? 255 : g;
  let T = st.bgLo + (((st.bgHi - st.bgLo) * g) >> 8);
  if (T < 100) st.cls = 1;
  for (let i = 0; i < NS; i++) {
    const dx = X - st.sX[i], dy = Y - st.sY[i];
    let al;
    switch (st.sType[i]) {
      case 0: {
        al = (st.sR[i] - isqrt(dx * dx + dy * dy)) * 8;
        break;
      }
      case 1: {
        const a = st.sA[i];
        let s = (dx * SIN[(a + 256) & 1023] + dy * SIN[a]) >> 14;
        s = s < 0 ? -s : s;
        if (st.sFlag[i]) {
          s -= st.sW[i];
          s = s < 0 ? -s : s;
        }
        al = (st.sR[i] - s) * 8;
        break;
      }
      case 2: {
        let s = isqrt(dx * dx + dy * dy) - st.sR[i];
        s = s < 0 ? -s : s;
        al = (st.sW[i] - s) * 10;
        if (al > 0) {
          const a = st.sA[i];
          let h = 256 + (((dx * SIN[(a + 256) & 1023] + dy * SIN[a]) >> 14) * 4);
          h = h < 0 ? 0 : h > 256 ? 256 : h;
          al = ((al > 256 ? 256 : al) * h) >> 8;
        }
        break;
      }
      case 3: {
        const n = vnoise((dx + 4096) >> 1, (dy + 4096) >> 1, st.sSeed[i]);
        al = (st.sR[i] + (((n - 128) * st.sR[i]) >> 9) - isqrt(dx * dx + dy * dy)) * 6;
        break;
      }
      default: {
        const a = st.sA[i], c = SIN[(a + 256) & 1023], sn = SIN[a];
        let s = (dx * c + dy * sn) >> 14, t = (dy * c - dx * sn) >> 14;
        const sp = st.sW[i];
        let q = ((s + 8192) % sp) - (sp >> 1);
        q = q < 0 ? -q : q;
        al = (14 - q) * 14;
        if (al > 0) {
          s = s < 0 ? -s : s;
          t = t < 0 ? -t : t;
          let wa = (st.sR[i] - s) * 8, wb = (2 * st.sR[i] - t) * 8;
          wa = wa < wb ? wa : wb;
          wa = wa < 0 ? 0 : wa > 256 ? 256 : wa;
          al = ((al > 256 ? 256 : al) * wa) >> 8;
        }
      }
    }
    if (al <= 0) continue;
    if (al > 256) al = 256;
    T += ((st.sTone[i] - T) * al) >> 8;
    if (al >= 128) st.cls = st.sTone[i] < 64 ? 1 : st.sTone[i] < 150 ? 2 : 3;
  }
  return T < 0 ? 0 : T > 255 ? 255 : T;
}

function newPage(st) {
  const u = (SIN[st.cA >>> 22] + SIN[st.cB >>> 22] + 32768) >> 8;
  st.interval = 1500000 + u * 9765;
  st.pageT = 0;
  stepComposition(st);
  const full = st.forceFull || st.sinceFull >= st.parts;
  st.forceFull = false;
  st.sinceFull = full ? 0 : st.sinceFull + 1;
  const m = st.mode;
  const tgt = st.tgt, ink = st.ink, drv = st.drv;
  for (let cy = 0; cy < CH; cy++)
    for (let cx = 0; cx < CW; cx++) {
      const c = cy * CW + cx;
      const T = pageTone(st, cx, cy);
      let tq, iq = 0;
      if (m === 0) tq = T > 45 + BAYER[((cy & 3) << 2) | (cx & 3)] * 10 ? 255 : 0;
      else if (m === 1) tq = T >= 150 ? 255 : 0;
      else if (m < 4) tq = (T >> 4) * 17;
      else {
        tq = st.cls === 1 ? 0 : 255;
        iq = st.cls === 2 ? 255 : 0;
      }
      drv[c] = full || tq !== tgt[c] || iq !== ink[c] ? 1 : 0;
      tgt[c] = tq;
      ink[c] = iq;
    }
  // the waveform's phases
  const seq = full ? (m === 4 ? FULL_RED : FULL) : PART[m];
  const n = seq.length >> 2;
  let t = 0;
  for (let j = 0; j < n; j++) {
    st.pKind[j] = seq[j * 4];
    st.pCurve[j] = seq[j * 4 + 1];
    st.pDur[j] = (st.pKind[j] < TARGET ? seq[j * 4 + 2] : (seq[j * 4 + 2] * st.durMul) >> 8) * 1000;
    st.pStart[j] = t;
    st.pE[j] = (seq[j * 4 + 3] * (st.pKind[j] < TARGET ? st.effFlash : st.effMul)) >> 8;
    st.pEF[j] = (seq[j * 4 + 3] * st.effFlash) >> 8;
    t += st.pDur[j];
  }
  st.nph = n;
  st.total = t;
  st.full = full;
  st.sweep = ((SWEEP_MS * st.durMul) >> 8) * 1000;
  // the waveform crosses the panel a line at a time, from one of eight sides and corners
  const dir = ((st.cA >>> 16) ^ (st.cB >>> 18)) & 7;
  st.nl = dir < 2 ? 64 : dir < 4 ? 63 : 79;
  for (let c = 0; c < NC; c++) {
    const x = c & 31, y = c >> 5, xr = 31 - x, yr = 63 - y;
    st.lin[c] = dir === 0 ? y : dir === 1 ? yr : dir === 2 ? x * 2 : dir === 3 ? xr * 2 : dir === 4 ? (x + 2 * y) >> 1 : dir === 5 ? (xr + 2 * y) >> 1 : dir === 6 ? (x + 2 * yr) >> 1 : (xr + 2 * yr) >> 1;
  }
  // where every capsule stands at the end of each phase
  const a = st.a, ar = st.ar, lv = st.lv, rv = st.rv, jit = st.jit;
  // cold pigment stalls in clouds four capsules across that wander from page to page
  const coldM = (st.cold8 * 120) >> 8, mx = st.cA >>> 22, my = st.cB >>> 22;
  for (let c = 0; c < NC; c++) {
    let v = a[c], r = ar[c];
    lv[c] = v;
    rv[c] = r;
    const jc = coldM ? jit[c] - ((vnoise(((c & 31) << 5) + mx, ((c >> 5) << 5) + my, 0x5bd1e9) * coldM) >> 8) : jit[c];
    // crosstalk: a capsule left alone takes a sixteenth of each driven neighbour's swing
    let xt = 0;
    if (!drv[c]) {
      const x = c & 31, y = c >> 5;
      if (x > 0 && drv[c - 1]) xt += tgt[c - 1] - a[c - 1];
      if (x < 31 && drv[c + 1]) xt += tgt[c + 1] - a[c + 1];
      if (y > 0 && drv[c - 32]) xt += tgt[c - 32] - a[c - 32];
      if (y < 63 && drv[c + 32]) xt += tgt[c + 32] - a[c + 32];
      xt >>= 4;
    }
    for (let j = 0; j < n; j++) {
      if (drv[c]) {
        // after a full flash the capsules land as well as the flash went; a partial drive feels the cold
        const ec = ((full && st.pKind[j] === TARGET ? st.pEF[j] : st.pE[j]) * jc) >> 8;
        let d = 0, dr = -r;
        switch (st.pKind[j]) {
          case NEGOLD: d = 255 - 2 * v; break;
          case DARK: d = -v; break;
          case LIGHT: d = 255 - v; break;
          case TARGET: d = tgt[c] - v; if (ink[c]) dr = 0; break;
          case RED: dr = ink[c] - r; break;
          default: dr = 0; // a shake comes back where it started
        }
        if (st.pKind[j] !== SHAKE) {
          v += (d * ec) >> 8;
          v = v < 0 ? 0 : v > 255 ? 255 : v;
        }
        r += (dr * ec) >> 8;
        r = r < 0 ? 0 : r > 255 ? 255 : r;
      } else if (xt && st.pKind[j] === TARGET) {
        v += xt;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      lv[(j + 1) * NC + c] = v;
      rv[(j + 1) * NC + c] = r;
    }
  }
  st.wave = true;
  st.waveT = 0;
  st.pages++;
}

function advance(st, us) {
  st.cA = (st.cA + Math.imul(us, 181)) >>> 0;
  st.cB = (st.cB + Math.imul(us, 113)) >>> 0;
  st.pageT += us;
  if (st.wave) {
    st.waveT += us;
    if (st.waveT >= st.total + (st.nl - 1) * st.sweep) {
      // the last line has finished: the capsules keep where they ended
      const o = st.nph * NC;
      for (let c = 0; c < NC; c++) {
        st.a[c] = st.lv[o + c];
        st.ar[c] = st.rv[o + c];
      }
      st.wave = false;
      st.idle = st.interval - st.pageT;
      if (st.idle < 250000) st.idle = 250000;
    }
  } else {
    st.idle -= us;
    if (st.idle <= 0) newPage(st);
  }
}

function knobs(st, kv) {
  let m = Math.floor(kv[0] + 0.5);
  m = (m < -2 ? -2 : m > 2 ? 2 : m) + 2;
  let p = Math.floor(kv[1] + 0.5);
  st.parts = p < 0 ? 0 : p > 8 ? 8 : p;
  let c = Math.floor(kv[2] * 256 + 0.5);
  st.cold8 = c < 0 ? 0 : c > 256 ? 256 : c;
  let d = Math.floor(kv[3] * 256 + 0.5);
  st.drift8 = d < 0 ? 0 : d > 256 ? 256 : d;
  st.durMul = 256 + 2 * st.cold8;
  st.effMul = 256 - ((st.cold8 * 112) >> 8);
  st.effFlash = 256 - ((st.cold8 * 24) >> 8);
  if (m !== st.mode) {
    if (st.mode >= 0) {
      st.forceFull = true;
      if (!st.wave && st.idle > 100000) st.idle = 100000;
    }
    st.mode = m;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  knobs(st, kv);
  if (!st.primed) {
    st.primed = true;
    for (let i = 0; i < NS; i++) rebirth(st, i);
    rebirthBg(st);
    st.forceFull = true;
    // run the panel ahead until eight pages have come and the last one has settled
    for (let n = 0; n < 1000 && (st.pages < 8 || st.wave); n++) advance(st, PRIME_STEP);
    // the settled page holds 1.6 s before the next one comes
    st.idle = 1600000;
  }
  advance(st, Math.round(dt * 1e6));
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const tex = st.tex, jit = st.jit, lv = st.lv, rv = st.rv, drv = st.drv, lin = st.lin;
  const LOA = st.LOA, LCV = st.LCV, LSH = st.LSH;
  // which phase each line is in, and how far through it
  if (st.wave)
    for (let l = 0; l < st.nl; l++) {
      const tau = st.waveT - l * st.sweep;
      let j = 0, cv = 0, sh = -1;
      if (tau >= st.total) j = st.nph;
      else if (tau > 0) {
        while (j < st.nph - 1 && tau >= st.pStart[j + 1]) j++;
        let p = Math.floor(((tau - st.pStart[j]) * 256) / st.pDur[j]);
        p = p > 256 ? 256 : p;
        cv = CURVE[st.pCurve[j] * 257 + p];
        if (st.pKind[j] === SHAKE) sh = st.pE[j];
      }
      LOA[l] = j * NC;
      LCV[l] = j < st.nph ? cv : 0;
      LSH[l] = sh;
    }
  for (let c = 0; c < NC; c++) {
    let v, r;
    if (!st.wave) {
      v = st.a[c];
      r = st.ar[c];
    } else {
      const l = lin[c], oa = LOA[l] + c, cv = LCV[l];
      const s0 = lv[oa];
      if (LSH[l] >= 0 && drv[c]) {
        v = s0 + (((((255 - 2 * s0) * ((LSH[l] * jit[c]) >> 8)) >> 8) * cv) >> 8);
        r = rv[oa];
      } else if (cv) {
        v = s0 + (((lv[oa + NC] - s0) * cv) >> 8);
        const r0 = rv[oa];
        r = r0 + (((rv[oa + NC] - r0) * cv) >> 8);
      } else {
        v = s0;
        r = rv[oa];
      }
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      r = r < 0 ? 0 : r > 255 ? 255 : r;
    }
    const base = v + tex[c] + 32, x0 = (c & 31) * 2, y0 = (c >> 5) * 2;
    for (let k = 0; k < 4; k++) {
      const i = (base + SUB[k]) * 3;
      let R = COL[i], G = COL[i + 1], Bc = COL[i + 2];
      if (r) {
        R += ((REDINK[0] - R) * r) >> 8;
        G += ((REDINK[1] - G) * r) >> 8;
        Bc += ((REDINK[2] - Bc) * r) >> 8;
      }
      display.setPixel(x0 + (k & 1), y0 + (k >> 1), R, G, Bc);
    }
  }
}
