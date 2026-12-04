// ===== Patternflow pattern =====
// Title:   Record Groove
// Family:  vinylgroove
// Idea:    A cutting lathe's inspection microscope looks at a disc being cut, where a stack of neighbouring turns of the spiral groove slides sideways as the disc turns, each turn a V trough whose wiggle is freshly made music, kick drums as big swings, hats as a fine ripple, held tones as steady waves, loud choruses spaced wide, quiet verses close, and a straight wide turn between tracks.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: microscope photographs of record grooves; variable-pitch disc cutting, the Westrex 45/45 stereo cut (1957) and Edison's hill-and-dale Diamond Disc (1912), names and years from memory; the drawing original, pattern round 339
// Round:   339
// ===============================
// @matrix 64x128
// @knobs Lathe=0..3.2, Pitch=0..4, Loudness=-1..1, Wear=0..1
//
// Knob 1: Lathe. How the disc is cut. 0, the opening, a mono lateral cut: the groove keeps its width and snakes sideways. 1 a stereo 45/45 cut: the upper wall carries the left channel and the lower wall the right, so the groove snakes, swells and pinches. 2 (from 1.5) an Edison hill-and-dale cut: the cutter moves up and down, so the groove stays in place and beads into dark swellings and narrow necks. 3 (from 2.5) a coarse 78 rpm shellac disc: brown-black, turns 1.6 times as far apart, an 8 LED groove instead of 5, wider and faster swings, and hiss as a grainy wall.
// Knob 2: Pitch. The lathe's base spacing between turns, 5.5 LED at 0 (about 17 turns on the panel), 9.5 LED at 2, the opening (about 10), 13.5 LED at 4 (about 8). Loud passages open it by up to 5 LED more, and the straight gap between songs by 6.
// Knob 3: Loudness. How the music is mastered. At -1 quiet and dynamic: a chorus swings about 1.5 LED, a verse barely ripples and the spacing hardly varies. At 0, the opening, a chorus reaches about 3 LED. At 1 a loud, compressed master: every section is driven into the limiter, the swings flatten into 3.5 LED plateaus and every turn is spaced wide.
// Knob 4: Wear. At 0 a clean new pressing. Dust motes ride on the disc, 2 by 2 LED specks, about one in view at the opening 0.06 and fifteen at 1; diagonal scratches 2 LED wide cross two to five turns from about 0.2; and from 0.13 the walls wear soft and ragged, their edges shaking up to two thirds of a LED at 1.
//
// The picture. The panel looks at the disc from the cutter's side: the cutter sits 16 LED right of the panel at its bottom edge and the microscope moves in with it, so the turns stay in their rows while the groove slides left through them at 30 LED a second (44 on the 78). The newest turn is the bottom one; every 17 seconds the disc has turned once and each wiggle shows again one row higher. The turns arc gently, 2.8 LED lower at the edges, as on a disc whose centre is far below. A groove is a dim rim, a dark trough at least 2 LED wide and a bright lower wall with a 2 LED gradient, lit by the ring light from above; the land between turns is black with a soft sheen that drifts on clocks of 37 and 53 s.
//
// The music. Each new piece of groove comes from a song made as it is cut: a tempo of 20 to 34 LED a beat, a bass line of four notes a bar, a two-tone pad and a lead motif, and sections drawn one after another, intro, verse, build, chorus, break and outro, then a gap of 6 to 10 blocks where the groove runs straight and wide, and a new song. A kick is a damped swing 10 LED a half wave, a snare a burst of rough wiggle, a hat a fine ripple 4.5 LED a wave. The lathe sets the spacing the way variable-pitch lathes do: each 32 LED of a turn is spaced by the base pitch plus the loudness of this turn and the next one in, so the spacing opens a turn ahead of a loud passage and closes in quiet ones. Mastering, spacing, the lathe and the wear are all applied when the frame is drawn, so every knob reaches the whole stack at once.
//
// The twin, record-groove.h, draws the same frames: all integer and fixed point, a sine from an integer polynomial, microsecond clocks and one 32-bit draw per random number, esp_random() where this draws Math.random(). Both work the music out at every other column and give the odd columns the mean of their neighbours, which keeps the board under 10 ms with 23 turns in view.

const W = 64;
const H = 128;
const LQ = 131072; // one turn of the spiral: 512 LED of groove, Q8
const BQ = 8192; // a pitch block: 32 LED of groove, Q8, sixteen to a turn
const NB = 1024; // block ring
const NS = 128; // section ring
const NT = 8; // song ring
const ND = 512; // dust ring
const JMAX = 448; // blocks behind the cutter a frame reads, 28 turns
const XC = 80; // the cutter's column, right of the panel
const YC = 134 * 256; // its turn's centre, below the panel, Q8
const GAP = 0, INTRO = 1, VERSE = 2, BUILD = 3, CHORUS = 4, BREAK = 5, OUTRO = 6;

// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}
// a kick: a damped swing whose waves lengthen as it falls, quarter-LED steps, Q12
const KICK = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const ph = ((i * 1024 * (640 - i)) / 51200) | 0;
  let env = i < 200 ? (((200 - i) * (200 - i) * 256) / 40000) | 0 : 0;
  if (i < 6) env = ((env * i) / 6) | 0;
  KICK[i] = (SIN[ph & 1023] * env) >> 10;
}
// a hat: a short ripple 4.5 LED a wave, quarter-LED steps, Q12
const HAT = new Int32Array(128);
for (let i = 0; i < 128; i++) {
  const ph = ((i * 1024) / 18) | 0;
  let env = i < 36 ? (((36 - i) * (36 - i) * 256) / 1296) | 0 : 0;
  if (i < 2) env = (env * (i + 1)) >> 2;
  HAT[i] = (SIN[ph & 1023] * env) >> 10;
}
// a snare's fall over 14 LED, quarter-LED steps, Q12
const SNR = new Int32Array(128);
for (let i = 0; i < 128; i++) SNR[i] = i < 56 ? (((56 - i) * (56 - i) * 4096) / 3136) | 0 : 0;
// a lead note's pluck over 40 LED, whole LED steps, Q8
const LENV = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  LENV[i] = i < 40 ? (((40 - i) * (40 - i) * 256) / 1600) | 0 : 0;
  if (i < 2) LENV[i] = (LENV[i] * (i + 1)) >> 2;
}
// the gentle arc of a turn, Q8
const ARC = new Int32Array(W);
for (let x = 0; x < W; x++) ARC[x] = (((2 * x - 63) * (2 * x - 63) * 64) / 360) | 0;
// intervals over the root, Q8: unison, fourth, fifth, minor third, second, major third, fifth below
const RAT = [256, 341, 384, 307, 288, 320, 171];
const PAD2 = [320, 384, 307, 341];
const PENT = [256, 288, 320, 384, 427];
const KX = [0, 0x0400, 0x0020, 0x0402];
// palettes from shade 0..255, by Lathe: stops of shade, red, green, blue
const PSTOPS = [
  [0, 0, 0, 0, 14, 5, 6, 11, 34, 14, 17, 28, 70, 44, 50, 70, 130, 120, 122, 136, 200, 214, 208, 204, 255, 255, 250, 238],
  [0, 0, 0, 0, 14, 3, 6, 12, 34, 8, 18, 34, 70, 26, 58, 84, 130, 76, 140, 172, 200, 170, 220, 240, 255, 236, 252, 255],
  [0, 0, 0, 0, 14, 6, 5, 12, 34, 16, 13, 30, 70, 50, 40, 78, 130, 128, 104, 170, 200, 210, 186, 240, 255, 250, 238, 255],
  [0, 1, 0, 0, 14, 10, 4, 1, 34, 24, 10, 3, 70, 66, 30, 10, 130, 150, 80, 30, 200, 226, 158, 82, 255, 255, 224, 166],
];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndN = (n) => Math.floor((rnd32() * n) / 4294967296);

function hash(n) {
  let h = Math.imul(n ^ 0x2c1b3c6d, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

// smooth noise riding on the groove, -128..127: knots every 2 LED (snare) or every LED (hiss, wear)
function noise2(s) {
  const n = s >>> 9;
  const a = (hash(n) & 255) - 128;
  const b = (hash(n + 1) & 255) - 128;
  return a + (((b - a) * ((s >>> 1) & 255)) >> 8);
}
// two at once for the two walls, from the low and the next byte of the same knots
let nzT = 0, nzB = 0;
function noise1(s) {
  const n = s >>> 8, f = s & 255;
  const h0 = hash(n ^ 0x51ed), h1 = hash((n + 1) ^ 0x51ed);
  const a = (h0 & 255) - 128, b = (h1 & 255) - 128;
  const c = ((h0 >>> 8) & 255) - 128, d = ((h1 >>> 8) & 255) - 128;
  nzT = a + (((b - a) * f) >> 8);
  nzB = c + (((d - c) * f) >> 8);
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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
  return {
    mode: -1, wq: -1, lq: -1, pq: 1024,
    sc: 28 * LQ, acc: 0, genEnd: 0,
    nSec: 0, nTrk: 0, nDust: 0, trk: 0, kind: OUTRO, left: 0,
    cS1: 0x243f6a88, cS2: 0x85a308d3,
    // songs: bar length Q8, bass per bar, pad, lead motif, hat density
    TBL: new Int32Array(NT), TBF: new Int32Array(NT * 4), TPF1: new Int32Array(NT), TPF2: new Int32Array(NT),
    TLF: new Int32Array(NT * 8), THD: new Int32Array(NT), TRB: new Int32Array(NT),
    // sections: start Q8, kind, song, masks of sixteenths and amplitudes Q12
    SS0: new Int32Array(NS), SKIND: new Int32Array(NS), STRK: new Int32Array(NS),
    SKM: new Int32Array(NS), SSM: new Int32Array(NS), SHM: new Int32Array(NS),
    SKA: new Int32Array(NS), SSA: new Int32Array(NS), SHA: new Int32Array(NS),
    SBA: new Int32Array(NS), SPA: new Int32Array(NS), SLA: new Int32Array(NS),
    // scratches, two a section: anchor Q8, threshold, turns crossed, LED along per turn
    CS: new Int32Array(NS * 2), CTH: new Int32Array(NS * 2), CNR: new Int32Array(NS * 2), CDX: new Int32Array(NS * 2),
    // dust: place Q8, place between turns 0..255, threshold, brightness
    DS: new Int32Array(ND), DF: new Int32Array(ND), DTH: new Int32Array(ND), DBR: new Int32Array(ND),
    // blocks: section, level 0..255, gap
    BSEC: new Uint8Array(NB), BLV: new Uint8Array(NB), BGAP: new Uint8Array(NB),
    // per frame: loudness a block, spacing a block, distance to the cutter at a block's start (Q12)
    E: new Int32Array(JMAX + 17), P: new Int32Array(JMAX + 1), G: new Int32Array(JMAX + 1),
    // tables the knobs build
    SOFT: new Int32Array(2049), CMP: new Int32Array(256), ENV: new Int32Array(256), drv: 4096,
    UP: new Int32Array(256), LO: new Int32Array(256), UP4: new Int32Array(256), LO4: new Int32Array(256), PAL: new Uint8Array(768),
    SHX: new Int32Array(W), SHY: new Int32Array(H),
    FB: new Uint8Array(W * H),
    // the mastered swing of both walls at every other column, the odd columns take the mean of their neighbours
    DLA: new Int32Array(33 * 40), DRA: new Int32Array(33 * 40), NK: new Int32Array(33),
  };
}

function nextKind(st) {
  const r = rnd32() >>> 16;
  const k = st.kind;
  if (k === GAP) return INTRO;
  if (k === INTRO) return r < 52429 ? VERSE : BUILD;
  if (k === VERSE) return r < 26214 ? BUILD : CHORUS;
  if (k === BUILD) return CHORUS;
  if (k === CHORUS) {
    if (st.left <= 0) return OUTRO;
    return r < 26214 ? VERSE : r < 45875 ? BREAK : r < 55705 ? CHORUS : BUILD;
  }
  if (k === BREAK) return r < 32768 ? BUILD : CHORUS;
  return GAP;
}

function newSong(st) {
  const t = st.nTrk & (NT - 1);
  st.nTrk++;
  st.trk = t;
  const beat = 20 + rndN(15);
  const fine = rndN(512);
  st.TBL[t] = beat * 1024 + fine;
  st.TRB[t] = (16777216 / st.TBL[t]) | 0;
  const root = 18 + rndN(12);
  st.TBF[t * 4] = (65536 / root) | 0;
  for (let i = 1; i < 4; i++) {
    const r = RAT[rndN(7)];
    st.TBF[t * 4 + i] = ((r << 8) / root) | 0;
  }
  const pad = 7 + rndN(5);
  st.TPF1[t] = (65536 / pad) | 0;
  const p2 = PAD2[rndN(4)];
  st.TPF2[t] = (st.TPF1[t] * p2) >> 8;
  const lead = 8 + rndN(3);
  for (let i = 0; i < 8; i++) {
    const r = PENT[rndN(5)];
    st.TLF[t * 8 + i] = ((r << 8) / lead) | 0;
  }
  st.THD[t] = rndN(2);
  st.left = 7 + rndN(5);
}

const vary = (a) => (a * (224 + rndN(64))) >> 8;

function genSection(st) {
  const kind = nextKind(st);
  if (kind === INTRO) newSong(st);
  st.kind = kind;
  st.left--;
  const t = st.trk;
  const j = st.nSec & (NS - 1);
  st.nSec++;
  let bars = 0, l0 = 0, l1 = 0, km = 0, sm = 0, hm = 0, ka = 0, sa = 0, ha = 0, ba = 0, pa = 0, la = 0, blocks = 0;
  if (kind === GAP) {
    blocks = 6 + rndN(5);
  } else if (kind === INTRO) {
    bars = 2 + rndN(3);
    l0 = 40;
    l1 = 110;
    pa = vary(2200);
    if (rnd32() >>> 31) ba = vary(800);
    if (rnd32() >>> 31) hm = 0x1111;
    ha = vary(500);
  } else if (kind === VERSE) {
    bars = 4 << rndN(2);
    l0 = 150 + rndN(30);
    l1 = l0;
    km = 0x0101 | KX[rndN(4)];
    sm = 0x1010;
    hm = 0x5555;
    ka = vary(2300);
    sa = vary(900);
    ha = vary(450);
    ba = vary(1000);
    pa = vary(500);
  } else if (kind === BUILD) {
    bars = 2 + rndN(3);
    l0 = 150;
    l1 = 235;
    km = 0x1111;
    sm = 0x1010;
    if (rnd32() >>> 31) sm = 0x1414;
    hm = 0xffff;
    ka = vary(1900);
    sa = vary(800);
    ha = vary(500);
    ba = vary(900);
    pa = vary(800);
  } else if (kind === CHORUS) {
    bars = 4 << rndN(2);
    l0 = 235 + rndN(21);
    l1 = l0;
    km = 0x1111;
    if (rnd32() >>> 31) km = 0x1511;
    sm = 0x1010;
    hm = st.THD[t] ? 0xffff : 0x5555;
    ka = vary(2400);
    sa = vary(1000);
    ha = vary(500);
    ba = vary(1100);
    pa = vary(600);
    la = vary(800);
  } else if (kind === BREAK) {
    bars = 2 + rndN(3);
    l0 = 90 + rndN(40);
    l1 = l0;
    if (rnd32() >>> 31) km = 0x0001;
    ka = vary(2000);
    ba = vary(1300);
    pa = vary(1400);
    if (rnd32() >>> 31) la = vary(600);
  } else {
    bars = 2 + rndN(3);
    l0 = 150;
    l1 = 16;
    km = 0x0101;
    sm = 0x1010;
    hm = 0x5555;
    ka = vary(2000);
    sa = vary(800);
    ha = vary(450);
    ba = vary(1000);
    pa = vary(700);
  }
  if (kind !== GAP) {
    blocks = (bars * st.TBL[t] + 4096) >> 13;
    if (blocks < 5) blocks = 5;
  }
  st.SS0[j] = st.genEnd | 0;
  st.SKIND[j] = kind;
  st.STRK[j] = t;
  st.SKM[j] = km;
  st.SSM[j] = sm;
  st.SHM[j] = hm;
  st.SKA[j] = ka;
  st.SSA[j] = sa;
  st.SHA[j] = ha;
  st.SBA[j] = ba;
  st.SPA[j] = pa;
  st.SLA[j] = la;
  const b0 = st.genEnd >>> 13;
  for (let i = 0; i < blocks; i++) {
    const slot = (b0 + i) & (NB - 1);
    st.BSEC[slot] = j;
    st.BLV[slot] = l0 + (((l1 - l0) * i) / blocks | 0);
    st.BGAP[slot] = kind === GAP ? 1 : 0;
  }
  // dust settles on the new groove, one mote to every 64 LED, each with the Wear it shows from
  const span = blocks * BQ;
  const nd = blocks >> 1;
  for (let i = 0; i < nd; i++) {
    const d = st.nDust & (ND - 1);
    st.nDust++;
    st.DS[d] = (st.genEnd + rndN(span)) | 0;
    st.DF[d] = rndN(256);
    st.DTH[d] = rndN(65536);
    st.DBR[d] = 190 + rndN(66);
  }
  // two scratches that may cross it
  for (let i = 0; i < 2; i++) {
    const c = j * 2 + i;
    st.CS[c] = (st.genEnd + rndN(span)) | 0;
    const th = rndN(65536);
    st.CTH[c] = kind === GAP ? 65536 : th;
    st.CNR[c] = 2 + rndN(4);
    const back = rnd32() >>> 31;
    const along = 6 + rndN(10);
    st.CDX[c] = back ? -along : along;
  }
  st.genEnd = (st.genEnd + span) >>> 0;
}

function fill(st) {
  const need = (st.sc + LQ + 2 * BQ) >>> 0;
  while (((st.genEnd - need) | 0) < 0) genSection(st);
}

// mastering: the soft limiter, the level each section is mastered to, and the excursion that sets the spacing
function buildMaster(st) {
  const lq = st.lq;
  const A = 700 + lq * 6;
  st.drv = lq <= 16 ? 1700 + lq * 150 : 4100 + (lq - 16) * 325;
  for (let i = 0; i <= 2048; i++) {
    const xq = i - 1024;
    const x2 = (xq * xq) >> 10;
    const poly = (xq * (3072 - x2)) >> 11;
    st.SOFT[i] = (A * poly) >> 10;
  }
  for (let lv = 0; lv < 256; lv++) {
    let c;
    if (lq <= 16) c = lv + (((((lv * lv) >> 8) - lv) * (16 - lq)) / 16 | 0);
    else c = lv === 0 ? 0 : lv + (((256 - lv) * (lq - 16) * 14) >> 8);
    st.CMP[lv] = c;
    let ix = (((3300 * c) >> 8) * st.drv) >> 14;
    if (ix > 1024) ix = 1024;
    st.ENV[lv] = st.SOFT[1024 + ix];
  }
}

// a groove's cross-section by distance from its edges in 1/32 LED steps: the dim upper rim and the lit lower wall
function buildProfile(st) {
  const m = st.mode, wq = st.wq;
  const scale = ((m === 3 ? 384 : 256) * (256 + wq * 2)) >> 8;
  const pk = 255 - wq;
  const fl = 3 + (wq >> 2);
  for (let i = 0; i < 256; i++) {
    const dd = ((i * 256) / scale) | 0;
    let u;
    if (dd < 40) u = 150 - ((90 * dd) / 40 | 0);
    else if (dd < 64) u = 60 - (((60 - fl) * (dd - 40)) / 24 | 0);
    else u = fl;
    u = (u * pk) >> 8;
    st.UP[i] = u < fl ? fl : u;
    let v = fl;
    if (dd < 76) {
      const t = ((dd * 256) / 76) | 0;
      v = fl + (((pk - fl) * (65536 - ((t * t * t) >> 8))) >> 16);
    }
    st.LO[i] = v;
  }
  // the four samples of a LED, one table read when they all fall on one wall
  for (let i = 0; i < 256; i++) {
    let u = 0, v = 0;
    for (let m = 0; m < 32; m += 8) {
      const k = i + m > 255 ? 255 : i + m;
      u += st.UP[k];
      v += st.LO[k];
    }
    st.UP4[i] = u;
    st.LO4[i] = v;
  }
}

function buildPalette(st) {
  const S = PSTOPS[st.mode];
  for (let v = 0; v < 256; v++) {
    let k = 0;
    while (k < 5 && v > S[(k + 1) * 4]) k++;
    const a = k * 4, b = a + 4;
    const span = S[b] - S[a];
    const f = (((v - S[a]) * 256) / span) | 0;
    for (let c = 0; c < 3; c++) st.PAL[v * 3 + c] = S[a + 1 + c] + (((S[b + 1 + c] - S[a + 1 + c]) * f) >> 8);
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.genEnd = 0;
  fill(st);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let mode = Math.floor(kv[0] + 0.5);
  mode = mode < 0 ? 0 : mode > 3 ? 3 : mode;
  let pq = Math.floor(kv[1] * 512);
  pq = pq < 0 ? 0 : pq > 2048 ? 2048 : pq;
  let lq = Math.floor((kv[2] + 1) * 16 + 0.5);
  lq = lq < 0 ? 0 : lq > 32 ? 32 : lq;
  let wq = Math.floor(kv[3] * 64 + 0.5);
  wq = wq < 0 ? 0 : wq > 64 ? 64 : wq;
  if (mode !== st.mode) {
    st.mode = mode;
    st.wq = wq;
    buildProfile(st);
    buildPalette(st);
  } else if (wq !== st.wq) {
    st.wq = wq;
    buildProfile(st);
  }
  if (lq !== st.lq) {
    st.lq = lq;
    buildMaster(st);
  }
  st.pq = pq;

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 250000 ? 250000 : us;
  st.acc += us * (mode === 3 ? 738 : 503);
  st.sc = (st.sc + (st.acc >>> 16)) >>> 0;
  st.acc &= 0xffff;
  st.cS1 = (st.cS1 + Math.imul(us, 116)) >>> 0;
  st.cS2 = (st.cS2 + Math.imul(us, 81)) >>> 0;
  fill(st);
}

// where the last hit of a mask of sixteenths stands before pb, Q8 LED, or -1
function since(mask, i16, pb, BL) {
  if (!mask) return -1;
  const m = mask & ((2 << i16) - 1);
  if (m) return pb - (((31 - Math.clz32(m)) * BL) >> 4);
  return pb + BL - (((31 - Math.clz32(mask)) * BL) >> 4);
}

let mL = 0, mR = 0, dL = 0, dR = 0;
// the two channels of the music at groove place s in section j, Q12
function music(st, s, j) {
  const t = st.STRK[j];
  const BL = st.TBL[t];
  const rel = (s - st.SS0[j]) | 0;
  // the bar from a reciprocal, never more than one short
  let nb = ((rel >> 8) * st.TRB[t]) >> 16;
  let pb = rel - nb * BL;
  if (pb >= BL) {
    nb++;
    pb -= BL;
  }
  const i16 = ((pb << 4) / BL) | 0;
  let L = 0, R = 0;
  const ka = st.SKA[j];
  if (ka) {
    const d = since(st.SKM[j], i16, pb, BL);
    if (d >= 0 && d < 16384) {
      const v = (ka * KICK[d >> 6]) >> 12;
      L += v;
      R += v;
    }
  }
  const sa = st.SSA[j];
  if (sa) {
    const d = since(st.SSM[j], i16, pb, BL);
    if (d >= 0 && d < 8192) {
      const v = (sa * ((SNR[d >> 6] * noise2(s)) >> 7)) >> 12;
      L += v;
      R += v;
    }
  }
  const ha = st.SHA[j], hm = st.SHM[j];
  if (ha && hm) {
    let m = hm & ((2 << i16) - 1);
    let h, d;
    if (m) {
      h = 31 - Math.clz32(m);
      d = pb - ((h * BL) >> 4);
    } else {
      h = 31 - Math.clz32(hm);
      d = pb + BL - ((h * BL) >> 4);
    }
    if (d >= 0 && d < 8192) {
      const v = (ha * HAT[d >> 6]) >> 12;
      // hats go left and right in turn
      if ((h >> 1) & 1) {
        L += v >> 1;
        R += v;
      } else {
        L += v;
        R += v >> 1;
      }
    }
  }
  const ba = st.SBA[j];
  if (ba) {
    const F = st.TBF[t * 4 + (nb & 3)];
    const ph = ((pb >> 8) * F + (((pb & 255) * F) >> 8)) & 65535;
    const v = (ba * SIN[ph >> 6]) >> 14;
    L += v;
    R += v;
  }
  const pa = st.SPA[j];
  if (pa) {
    const F1 = st.TPF1[t], F2 = st.TPF2[t];
    const r8 = rel >> 8, rf = rel & 255;
    const p1 = (pa * SIN[((r8 * F1 + ((rf * F1) >> 8)) & 65535) >> 6]) >> 14;
    const p2 = (pa * SIN[((r8 * F2 + ((rf * F2) >> 8)) & 65535) >> 6]) >> 14;
    L += p1 + (p2 >> 2);
    R += (p1 >> 2) + p2;
  }
  const la = st.SLA[j];
  if (la) {
    const e8 = i16 >> 1;
    const F = st.TLF[t * 8 + e8];
    const pn = pb - ((e8 * BL) >> 3);
    const ph = ((pn >> 8) * F + (((pn & 255) * F) >> 8)) & 65535;
    const e = pn >> 8;
    const v = (la * ((SIN[ph >> 6] * LENV[e > 63 ? 63 : e]) >> 8)) >> 14;
    L += v;
    R += v >> 1;
  }
  mL = L;
  mR = R;
}

// the music at groove place s, mastered: how far each wall swings, Q8 LED
function swing(st, s) {
  const slot = (s >>> 13) & (NB - 1);
  const lv = st.BLV[slot];
  if (!lv) {
    dL = 0;
    dR = 0;
    return;
  }
  music(st, s, st.BSEC[slot]);
  const c = st.CMP[lv], drv = st.drv;
  let iL = (((mL * c) >> 8) * drv) >> 14;
  let iR = (((mR * c) >> 8) * drv) >> 14;
  iL = iL < -1024 ? -1024 : iL > 1024 ? 1024 : iL;
  iR = iR < -1024 ? -1024 : iR > 1024 ? 1024 : iR;
  dL = st.SOFT[iL + 1024];
  dR = st.SOFT[iR + 1024];
}

export function draw(display, params) {
  if (!params.st || params.st.mode < 0) update(0, null, params);
  const st = params.st;
  const mode = st.mode, wq = st.wq;
  const sc = st.sc;
  const bc = sc >>> 13;
  const BLV = st.BLV, BGAP = st.BGAP;
  const E = st.E, P = st.P, G = st.G, ENV = st.ENV;

  // the lathe's spacing a block: the base pitch, this turn's loudness and the next turn's in, wider between songs
  let base = 1408 + st.pq;
  let xs = 192, gx = 1536;
  if (mode === 3) {
    base = (base * 410) >> 8;
    xs = 260;
    gx = 2304;
  }
  for (let j = -16; j <= JMAX; j++) E[j + 16] = ENV[BLV[(bc - j) & (NB - 1)]];
  for (let j = 0; j <= JMAX; j++) {
    const slot = (bc - j) & (NB - 1);
    P[j] = base + (((E[j + 16] + E[j]) * xs) >> 8) + (BGAP[slot] ? gx : 0);
  }
  G[0] = ((sc & 8191) * P[0]) >> 13;
  for (let j = 1; j <= JMAX; j++) G[j] = G[j - 1] + P[j];

  // the land's sheen, drifting
  const SHX = st.SHX, SHY = st.SHY;
  const cy = 64 * 256 + ((SIN[st.cS1 >>> 22] * 60) >> 6);
  const cx = 32 * 256 + ((SIN[st.cS2 >>> 22] * 40) >> 6);
  for (let y = 0; y < H; y++) {
    let d = (y * 256 + 128 - cy) >> 8;
    d = d < 0 ? -d : d;
    const t = d > 90 ? 0 : 90 - d;
    SHY[y] = (t * t) >> 5;
  }
  for (let x = 0; x < W; x++) {
    let d = (x * 256 + 128 - cx) >> 8;
    d = d < 0 ? -d : d;
    const t = d > 64 ? 0 : 64 - d;
    SHX[x] = 128 + ((t * t) >> 5);
  }

  // the place of groove s on the panel, through the spacing table: y in Q8, or far above past the table
  const yOf = (s, x) => {
    const jb = (bc - (s >>> 13)) & 0x7ffff;
    if (jb > JMAX) return -1 << 20;
    return YC - ((G[jb] - (((s & 8191) * P[jb]) >> 13)) >> 4) + ARC[x < 0 ? 0 : x > 63 ? 63 : x];
  };

  // dust and scratches first, into an overlay the columns take the brighter of
  const FB = st.FB;
  if (wq > 0) {
    FB.fill(0);
    const thr = wq * 1024;
    // dust riding on the disc: 2 by 2 LED specks
    for (let d = 0; d < ND; d++) {
      if (st.DTH[d] >= thr) continue;
      const s = st.DS[d] >>> 0;
      const o = (sc - s) | 0;
      if (o < 0 || o > JMAX * BQ) continue;
      const xq = XC * 256 - (o & (LQ - 1));
      if (xq < -256 || xq >= W * 256 + 256) continue;
      const xi = xq >> 8;
      const y0 = yOf(s, xi);
      const y1 = yOf((s - LQ) >>> 0, xi);
      if (y1 < -(1 << 19)) continue;
      const yq = y0 + (((y1 - y0) * st.DF[d]) >> 8);
      if (yq < -512 || yq >= H * 256 + 512) continue;
      const br = st.DBR[d];
      const ax = xq - 256, ay = yq - 256;
      const fx = ax & 255, fy = ay & 255;
      const ix = ax >> 8, iy = ay >> 8;
      for (let v = 0; v < 3; v++) {
        const py = iy + v;
        if (py < 0 || py >= H) continue;
        const wy = v === 0 ? 256 - fy : v === 1 ? 256 : fy;
        for (let u = 0; u < 3; u++) {
          const px = ix + u;
          if (px < 0 || px >= W) continue;
          const wx = u === 0 ? 256 - fx : u === 1 ? 256 : fx;
          const val = (br * ((wx * wy) >> 8)) >> 8;
          const pi = py * W + px;
          if (val > FB[pi]) FB[pi] = val;
        }
      }
    }
    // scratches: straight streaks 2 LED wide across several turns
    const cthr = wq > 12 ? (wq - 12) * 630 : 0;
    for (let c = 0; c < NS * 2; c++) {
      if (st.CTH[c] >= cthr) continue;
      const s0 = st.CS[c] >>> 0;
      const o = (sc - s0) | 0;
      const nr = st.CNR[c], dxr = st.CDX[c];
      if (o < 0 || o + nr * LQ > JMAX * BQ) continue;
      const x0 = XC * 256 - (o & (LQ - 1));
      const x1 = x0 + nr * dxr * 256;
      const xa = x0 < x1 ? x0 : x1, xb = x0 < x1 ? x1 : x0;
      if (xb < -512 || xa >= W * 256 + 512) continue;
      const s1 = (s0 - nr * LQ + nr * dxr * 256) >>> 0;
      const y0 = yOf(s0, x0 >> 8);
      const y1 = yOf(s1, x1 >> 8);
      const ddx = x1 - x0, ddy = y1 - y0;
      const adx = (ddx < 0 ? -ddx : ddx) >> 4, ady = (ddy < 0 ? -ddy : ddy) >> 4;
      const len = isqrt((ddx >> 4) * (ddx >> 4) + (ddy >> 4) * (ddy >> 4));
      if (len === 0) continue;
      const cosq = ((adx * 256) / len) | 0;
      const reach = ((ady * 16) / adx | 0) * 16 + 512;
      let c0 = xa >> 8, c1 = xb >> 8;
      if (c0 < 0) c0 = 0;
      if (c1 > W - 1) c1 = W - 1;
      for (let px = c0; px <= c1; px++) {
        const yl = y0 + (((ddy >> 4) * ((px * 256 + 128 - x0) >> 4)) / (nr * dxr) | 0);
        let r0 = (yl - reach) >> 8, r1 = (yl + reach) >> 8;
        if (r0 < 0) r0 = 0;
        if (r1 > H - 1) r1 = H - 1;
        for (let py = r0; py <= r1; py++) {
          let dist = py * 256 + 128 - yl;
          dist = ((dist < 0 ? -dist : dist) * cosq) >> 8;
          if (dist >= 320) continue;
          const val = dist <= 154 ? 190 : ((190 * (320 - dist)) / 166) | 0;
          const pi = py * W + px;
          if (val > FB[pi]) FB[pi] = val;
        }
      }
    }
  }

  const w0 = mode === 3 ? 2048 : mode === 2 ? 1408 : 1280;
  const hw = w0 >> 1;
  const fuzz = (mode === 3 ? 90 : 0) + (wq > 8 ? (wq - 8) * 3 : 0);
  const UP = st.UP, LO = st.LO, UP4 = st.UP4, LO4 = st.LO4;
  const PAL = st.PAL;
  const ov = wq > 0;
  const DLA = st.DLA, DRA = st.DRA, NK = st.NK;

  // the music at the even columns and one past the edge, a little beyond the turns the columns draw
  for (let c2 = 0; c2 <= 32; c2++) {
    const x = c2 * 2;
    let s = (sc - (XC - x) * 256) >>> 0;
    let n = 0;
    for (let k = 0; k < 40; k++, s = (s - LQ) >>> 0) {
      const jb = (bc - (s >>> 13)) & 0x7ffff;
      if (jb > JMAX) break;
      const yc = YC - ((G[jb] - (((s & 8191) * P[jb]) >> 13)) >> 4) + ARC[x > 63 ? 63 : x];
      if (yc < -6144) break;
      swing(st, s);
      DLA[c2 * 40 + k] = dL;
      DRA[c2 * 40 + k] = dR;
      n = k + 1;
    }
    NK[c2] = n;
  }

  // column by column, newest turn at the bottom: land up to each groove, then the groove
  for (let x = 0; x < W; x++) {
    const shx = SHX[x];
    let yCur = H - 1;
    let s = (sc - (XC - x) * 256) >>> 0;
    for (let k = 0; k < 40; k++, s = (s - LQ) >>> 0) {
      const jb = (bc - (s >>> 13)) & 0x7ffff;
      if (jb > JMAX) break;
      const yc = YC - ((G[jb] - (((s & 8191) * P[jb]) >> 13)) >> 4) + ARC[x];
      if (yc < -4096) break;
      if (yc > 36352) continue;
      const a2 = x >> 1;
      if (!(x & 1) && k < NK[a2]) {
        dL = DLA[a2 * 40 + k];
        dR = DRA[a2 * 40 + k];
      } else if (x & 1 && k < NK[a2] && k < NK[a2 + 1]) {
        dL = (DLA[a2 * 40 + k] + DLA[a2 * 40 + 40 + k]) >> 1;
        dR = (DRA[a2 * 40 + k] + DRA[a2 * 40 + 40 + k]) >> 1;
      } else swing(st, s);
      let yT, yB;
      if (mode === 0) {
        const m = (dL + dR) >> 1;
        yT = yc - hw + m;
        yB = yT + w0;
      } else if (mode === 1) {
        // the upper wall carries the left channel, the lower wall the right
        yT = yc - hw + dL;
        yB = yc + hw + dR;
        if (yB - yT < 640) {
          const mid = (yT + yB) >> 1;
          yT = mid - 320;
          yB = mid + 320;
        }
      } else if (mode === 2) {
        // the cutter moves up and down: deeper is wider
        const m = (dL + dR) >> 1;
        let d = m > 0 ? (m * 3) >> 2 : (m * 3) >> 3;
        if (d < -(w0 - 640) >> 1) d = -(w0 - 640) >> 1;
        yT = yc - hw - d;
        yB = yc + hw + d;
      } else {
        const m = (((dL + dR) >> 1) * 346) >> 8;
        yT = yc - hw + m;
        yB = yT + w0;
      }
      if (fuzz) {
        noise1(s);
        yT += (nzT * fuzz) >> 7;
        yB += (nzB * fuzz) >> 7;
        if (yB - yT < 512) yB = yT + 512;
      }
      let p0 = yT >> 8, p1 = (yB - 1) >> 8;
      if (p0 < 0) p0 = 0;
      if (p1 > yCur) p1 = yCur;
      if (p1 < -1) p1 = -1;
      // the land below this groove
      for (let y = yCur; y > p1; y--) {
        let v = 12 + ((SHY[y] * shx) >> 11);
        if (ov && FB[y * W + x] > v) v = FB[y * W + x];
        display.setPixel(x, y, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
      }
      // the trough: four samples a LED of the cross-section at their distance from the edges
      for (let py = p1; py >= p0; py--) {
        const top = py * 256;
        const pB = top - yT, qB = yB - top;
        let v;
        if (pB >= 0 && qB >= 256 && pB + 224 < qB - 224) {
          const i = (pB + 32) >> 3;
          v = UP4[i > 255 ? 255 : i] >> 2;
        } else if (pB >= 0 && qB >= 256 && pB + 32 >= qB - 32) {
          const i = (qB - 224) >> 3;
          v = LO4[i > 255 ? 255 : i] >> 2;
        } else {
          const land = 12 + ((SHY[py] * shx) >> 11);
          let a = 0;
          for (let o = 32; o < 256; o += 64) {
            const Y = top + o;
            if (Y < yT || Y >= yB) a += land;
            else {
              const pp = Y - yT, q = yB - Y;
              a += pp < q ? UP[pp >> 3 > 255 ? 255 : pp >> 3] : LO[q >> 3 > 255 ? 255 : q >> 3];
            }
          }
          v = a >> 2;
        }
        if (ov && FB[py * W + x] > v) v = FB[py * W + x];
        display.setPixel(x, py, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
      }
      if (p0 - 1 < yCur) yCur = p0 - 1;
    }
    // the land above the last groove
    for (let y = yCur; y >= 0; y--) {
      let v = 12 + ((SHY[y] * shx) >> 11);
      if (ov && FB[y * W + x] > v) v = FB[y * W + x];
      display.setPixel(x, y, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
    }
  }
}
