// ===== Patternflow pattern =====
// Title:   Copy of a Copy
// Family:  serialcopy
// Idea:    The panel is a stack of frames and each one is redrawn, over and over, from the frame above it by a hand with the same few habits and its own small slips, so the free shapes drawn at the top lose their wobble, their stripes and their odd colours a little at every step down until the bottom frames hold the copyists' habit: a row of dots, a stack of bars, nested rings or a spray of spiky stars; a new shape at the top, or one copyist's mistake halfway down, runs down the stack as a wave.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 447; serial reproduction of drawings, as in Frederic Bartlett's Remembering (1932)
// Round:   447
// ===============================
// @matrix 64x128
// @knobs Habit=0..3, Generations=0..5, Care=-1..1, Slips=-1..1
//
// Knob 1: Habit. What every copyist drifts toward: at 0 round dots in a row, at 1 bars stacked across, at 2 rings nested in the middle, at 3 the opposite of tidying, each copy turning the shape a little and swelling its stronger of four or five lobes into the points of a star. Between two stops the copyists lean both ways.
// Knob 2: Generations. How many frames the stack holds: 3 at 0, 5 at 2, 8 at 5. More frames are smaller and take a change further down.
// Knob 3: Care. How faithful each copy is: at -1 one step down already loses most of the original, at 1 the bottom frame still holds the top one's shapes with only the hands' own small errors.
// Knob 4: Slips. How often a copyist gets one shape wrong for a few seconds, leaving it out, taking the wrong ink or drawing it the other way round, and every frame under it copies the mistake: none at -1, one every seven seconds or so at the start, about one a second at 1.

const W = 64;
const H = 128;
const NS = 4; // shapes a frame holds
const GMAX = 8; // frames
const NV = 32; // corners of a shape's outline
const GAP = 2; // dark rows between two frames
const TICK = 33333; // microseconds a step
const WARM = 600; // steps run before the first frame: 20 s
const RATE = 150; // how fast a copy closes on what it copies, 4096ths a step
const UCAP = 26; // the most LEDs a unit of size spans

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
const sinA = (a) => SIN[a & 4095];
const cosA = (a) => SIN[(a + 1024) & 4095];
// the sine of a phase that turns 2^24 a turn, Q15
const sinP = (p) => SIN[(p >> 12) & 4095];
// an angle's difference, -2048..2047
const wrap = (d) => ((d + 2048) & 4095) - 2048;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fdiv = (a, b) => Math.floor(a / b);

// the inks, 256 hues: full colour lifted off black so no ink goes brown on the panel
const INK = new Uint8Array(256 * 3);
for (let h = 0; h < 256; h++) {
  const s6 = h * 6;
  const sec = s6 >> 8;
  const f = s6 & 255;
  let r = 0;
  let g = 0;
  let b = 0;
  if (sec === 0) [r, g, b] = [255, f, 0];
  else if (sec === 1) [r, g, b] = [255 - f, 255, 0];
  else if (sec === 2) [r, g, b] = [0, 255, f];
  else if (sec === 3) [r, g, b] = [0, 255 - f, 255];
  else if (sec === 4) [r, g, b] = [f, 0, 255];
  else [r, g, b] = [255, 0, 255 - f];
  INK[h * 3] = 34 + ((r * 221) >> 8);
  INK[h * 3 + 1] = 34 + ((g * 221) >> 8);
  INK[h * 3 + 2] = 34 + ((b * 221) >> 8);
}
// the copyists' four inks: coral, amber, teal, violet
const FAV = [4010, 450, 2000, 3050];
// a stripe's shadow across its four LEDs, 0..256
const STR = new Int32Array(64);
for (let i = 0; i < 64; i++) STR[i] = Math.abs(i - 32) * 8;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
const rndR = (st, a, b) => a + rndInt(st, b - a + 1);

// where a shape at x, y of these sizes, turn and wobble may stand so it stays wholly inside its frame; into st.kx, st.ky
function inside(st, x, y, rx, ry, rot, wob) {
  const c = Math.abs(cosA(rot));
  const sn = Math.abs(sinA(rot));
  const g = 4096 + (wob > 4096 ? 4096 : wob);
  const ex = (((rx * c + ry * sn) >> 15) * g) >> 12;
  const ey = (((rx * sn + ry * c) >> 15) * g) >> 12;
  const ew = (ex * st.u) >> 6;
  const eh = Math.floor((ey * st.u) / st.fh);
  st.kx = ew >= 2048 ? 2048 : clamp(x, ew, 4096 - ew);
  st.ky = eh >= 2048 ? 0 : clamp(y, eh - 2048, 2048 - eh);
}
const wobble = (st, s) => Math.abs(st.A[s * 4]) + Math.abs(st.A[s * 4 + 1]) + Math.abs(st.A[s * 4 + 2]) + Math.abs(st.A[s * 4 + 3]);

function newState() {
  const M = GMAX * NS;
  return {
    seed: 1,
    init: false,
    tacc: 0,
    // a shape in every frame: where, how big across and up, its wobble, turn, ink, stripes and how present
    X: new Int32Array(M), // 4096ths of the width
    Y: new Int32Array(M), // 4096ths of the frame's height about its middle
    RX: new Int32Array(M), // 4096ths of a unit
    RY: new Int32Array(M),
    A: new Int32Array(M * 4), // wobble of 2 to 5 lobes, 4096ths of the radius
    P: new Int32Array(M * 4), // their phases, 4096 a turn
    ROT: new Int32Array(M),
    HUE: new Int32Array(M),
    DET: new Int32Array(M), // stripes, 0..4096
    SANG: new Int32Array(M),
    PRES: new Int32Array(M),
    // the original's wander
    BX: new Int32Array(NS),
    BY: new Int32Array(NS),
    AX: new Int32Array(NS),
    AY: new Int32Array(NS),
    Q1: new Int32Array(NS),
    Q2: new Int32Array(NS),
    R1: new Int32Array(NS),
    R2: new Int32Array(NS),
    PR: new Int32Array(NS * 4),
    leaving: new Uint8Array(NS),
    nextRep: 0,
    // each copyist's hand: its errors now and where they are drifting
    EX: new Int32Array(M),
    EY: new Int32Array(M),
    ER: new Int32Array(M),
    EH: new Int32Array(M),
    EA: new Int32Array(M),
    TX: new Int32Array(M),
    TY: new Int32Array(M),
    TR: new Int32Array(M),
    TH: new Int32Array(M),
    TA: new Int32Array(M),
    nextHand: 0,
    // slips: steps left and which kind
    SLT: new Int32Array(M),
    SLK: new Uint8Array(M),
    slipAcc: 0,
    // ranks in the frame above
    RK: new Int32Array(NS * 3),
    // drawing
    VX: new Int32Array(NV * NS), // outlines of a frame's shapes, in drawing order
    VY: new Int32Array(NV * NS),
    OY0: new Int32Array(NS),
    OY1: new Int32Array(NS),
    OCX: new Int32Array(NS),
    OCY: new Int32Array(NS),
    XS: new Int32Array(16),
    XT: new Int32Array(16),
    cx0: 0,
    cx1: 0,
    COV: new Int32Array(W),
    ORD: new Int32Array(NS),
    RR: new Int32Array(W),
    RG: new Int32Array(W),
    RB: new Int32Array(W),
    kx: 0,
    ky: 0,
    k1: 0,
    G: 5,
    fh: 24,
    u: 24,
    care: 2048,
    slip: 2170,
  };
}

// ---- the original ----

function newShape(st, i) {
  // it goes where the other shapes are not
  let far = -1;
  for (let t = 0; t < 4; t++) {
    const x = rndR(st, 700, 3396);
    const y = rndR(st, -1000, 1000);
    let m = 0x7fffffff;
    for (let j = 0; j < NS; j++) {
      if (j === i || st.PRES[j] === 0) continue;
      const dx = x - st.BX[j];
      const dy = (y - st.BY[j]) >> 1;
      const d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > far) {
      far = m;
      st.BX[i] = x;
      st.BY[i] = y;
    }
  }
  st.AX[i] = rndR(st, 120, 420);
  st.AY[i] = rndR(st, 150, 520);
  st.Q1[i] = rndInt(st, 65536) << 8;
  st.Q2[i] = rndInt(st, 65536) << 8;
  st.R1[i] = rndR(st, 7000, 20000);
  st.R2[i] = rndR(st, 6000, 17000);
  st.RX[i] = rndR(st, 900, 1350);
  st.RY[i] = (st.RX[i] * rndR(st, 2900, 5000)) >> 12;
  const amp = [800, 650, 480, 380];
  for (let k = 0; k < 4; k++) {
    st.A[i * 4 + k] = rndR(st, -amp[k], amp[k]);
    st.P[i * 4 + k] = rndInt(st, 4096);
    st.PR[i * 4 + k] = rndR(st, -5, 5);
  }
  st.ROT[i] = rndInt(st, 4096);
  // an ink none of the others holds
  let h = rndInt(st, 4096);
  for (let t = 0; t < 3; t++) {
    let near = 4096;
    for (let j = 0; j < NS; j++) {
      if (j === i || st.PRES[j] === 0) continue;
      const d = Math.abs(wrap(h - st.HUE[j]));
      if (d < near) near = d;
    }
    if (near > 560) break;
    h = rndInt(st, 4096);
  }
  st.HUE[i] = h;
  st.DET[i] = rndR(st, 2600, 4096);
  st.SANG[i] = rndInt(st, 4096);
}

function moveOriginal(st) {
  // the drawn shapes keep some room between them, so the first copyist sees four shapes and not one heap
  for (let i = 0; i < NS; i++) {
    if (st.PRES[i] === 0) continue;
    for (let j = i + 1; j < NS; j++) {
      if (st.PRES[j] === 0) continue;
      const sum = ((st.RX[i] + st.RX[j]) * st.u) >> 6;
      const dx = st.X[j] - st.X[i];
      if (Math.abs(dx) < sum - (sum >> 3)) {
        const push = dx >= 0 ? 8 : -8;
        st.BX[i] = clamp(st.BX[i] - push, 600, 3496);
        st.BX[j] = clamp(st.BX[j] + push, 600, 3496);
      }
    }
  }
  for (let i = 0; i < NS; i++) {
    st.Q1[i] = (st.Q1[i] + st.R1[i]) & 0xffffff;
    st.Q2[i] = (st.Q2[i] + st.R2[i]) & 0xffffff;
    inside(st, st.BX[i] + ((sinP(st.Q1[i]) * st.AX[i]) >> 15), st.BY[i] + ((sinP(st.Q2[i]) * st.AY[i]) >> 15), st.RX[i], st.RY[i], st.ROT[i], wobble(st, i));
    st.X[i] = st.kx;
    st.Y[i] = st.ky;
    for (let k = 0; k < 4; k++) st.P[i * 4 + k] = (st.P[i * 4 + k] + st.PR[i * 4 + k]) & 4095;
    if (st.leaving[i]) {
      st.PRES[i] -= 96;
      if (st.PRES[i] <= 0) {
        st.PRES[i] = 0;
        st.leaving[i] = 0;
        newShape(st, i);
      }
    } else if (st.PRES[i] < 4096) st.PRES[i] = Math.min(4096, st.PRES[i] + 64);
  }
  if (--st.nextRep <= 0) {
    st.leaving[rndInt(st, NS)] = 1;
    st.nextRep = rndR(st, 360, 660);
  }
}

// ---- the copyists ----

function newHand(st, g) {
  for (let i = 0; i < NS; i++) {
    const s = g * NS + i;
    st.TX[s] = rndR(st, -260, 260);
    st.TY[s] = rndR(st, -330, 330);
    st.TR[s] = rndR(st, -200, 200);
    st.TH[s] = rndR(st, -130, 130);
    st.TA[s] = rndR(st, -260, 260);
  }
}

// ranks in frame f: by x, by y, by size, biggest first
function rank(st, f) {
  const o = f * NS;
  for (let i = 0; i < NS; i++) {
    let rx = 0;
    let ry = 0;
    let rs = 0;
    const si = st.RX[o + i] * st.RY[o + i];
    for (let j = 0; j < NS; j++) {
      if (j === i) continue;
      if (st.X[o + j] < st.X[o + i] || (st.X[o + j] === st.X[o + i] && j < i)) rx++;
      if (st.Y[o + j] < st.Y[o + i] || (st.Y[o + j] === st.Y[o + i] && j < i)) ry++;
      const sj = st.RX[o + j] * st.RY[o + j];
      if (sj > si || (sj === si && j < i)) rs++;
    }
    st.RK[i * 3] = rx;
    st.RK[i * 3 + 1] = ry;
    st.RK[i * 3 + 2] = rs;
  }
}

const NEST = [1900, 1450, 1000, 580];

// where habit stop h sends shape i copied from source s; into out: x, y, rx, ry, its strongest lobe (4096 keeps it), stripes, how much it turns each copy, and the other lobes
function habit(st, h, i, s, out) {
  const rkx = st.RK[i * 3];
  const rky = st.RK[i * 3 + 1];
  const rks = st.RK[i * 3 + 2];
  if (h === 0) {
    out[0] = 512 + rkx * 1024;
    out[1] = 0;
    out[2] = 1100;
    out[3] = 1100;
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else if (h === 1) {
    out[0] = 2048;
    out[1] = -1380 + rky * 920;
    out[2] = 3900;
    out[3] = 330;
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else if (h === 2) {
    out[0] = 2048;
    out[1] = 0;
    out[2] = NEST[rks];
    out[3] = NEST[rks];
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else {
    out[0] = clamp(st.X[s] + ((st.X[s] - 2048) >> 2), 450, 3646);
    out[1] = clamp(st.Y[s] + (st.Y[s] >> 2), -1500, 1500);
    out[2] = 860;
    out[3] = 860;
    out[4] = 7000;
    out[5] = 4096;
    out[6] = 4096;
    out[7] = 0;
  }
}

const HA = new Int32Array(8);
const HB = new Int32Array(8);
const LT = new Int32Array(4);

function copyFrame(st, g) {
  const src = (g - 1) * NS;
  const dst = g * NS;
  const pull = 2700 - ((st.care * 1700) >> 12);
  const errS = 4096 - ((st.care * 3500) >> 12);
  const h0 = st.k1 >> 12;
  const h1 = h0 >= 3 ? 3 : h0 + 1;
  // copyists stay near the closer stop and cross over quickly between them
  let hf = h0 >= 3 ? 0 : st.k1 & 4095;
  hf = (((hf * hf) >> 12) * (12288 - 2 * hf)) >> 12;
  hf = (((hf * hf) >> 12) * (12288 - 2 * hf)) >> 12;
  rank(st, g - 1);
  for (let i = 0; i < NS; i++) {
    const s = src + i;
    const d = dst + i;
    habit(st, h0, i, s, HA);
    habit(st, h1, i, s, HB);
    const att = (k) => HA[k] + (((HB[k] - HA[k]) * hf) >> 12);
    let tX = st.X[s] + (((att(0) - st.X[s]) * pull) >> 12) + ((st.EX[d] * errS) >> 12);
    let tY = st.Y[s] + (((att(1) - st.Y[s]) * pull) >> 12) + ((st.EY[d] * errS) >> 12);
    // a hand draws a shape a few hundredths too big or too small
    const eR = 4096 + ((st.ER[d] * errS) >> 12);
    const tRX = ((st.RX[s] + (((att(2) - st.RX[s]) * pull) >> 12)) * eR) >> 12;
    const tRY = ((st.RY[s] + (((att(3) - st.RY[s]) * pull) >> 12)) * eR) >> 12;
    const wsc = att(4);
    const wlo = att(7);
    const tD = st.DET[s] + (((att(5) - st.DET[s]) * ((pull * 3) >> 2)) >> 12);
    // a tidy hand turns the shape square to the frame, the spiky one turns it on a little more each copy
    const tidy = ((((-st.ROT[s] + 1024) & 2047) - 1024) * Math.min(4096, pull * 2)) >> 12;
    const tR = st.ROT[s] + tidy + (((180 - tidy) * att(6)) >> 12);
    // the ink drifts toward the nearest of the copyists' four
    let bd = 4096;
    for (let f = 0; f < 4; f++) {
      const dd = wrap(FAV[f] - st.HUE[s]);
      if (Math.abs(dd) < Math.abs(bd)) bd = dd;
    }
    let tH = st.HUE[s] + ((bd * pull) >> 12) + ((st.EH[d] * errS) >> 12);
    let tP = st.PRES[s];
    if (st.SLT[d] > 0) {
      st.SLT[d]--;
      const k = st.SLK[d];
      if (k === 0) tP = 0;
      else if (k === 1) tH += 1365;
      else tX = 4096 - tX;
    }
    // higher lobes are lost faster; the spiky habit swells the shape's stronger of four or five points and drops the rest
    const top = Math.abs(st.A[s * 4 + 2]) >= Math.abs(st.A[s * 4 + 3]) ? 2 : 3;
    let wob = 0;
    for (let k = 0; k < 4; k++) {
      const a = st.A[s * 4 + k];
      const pk = Math.min(4096, Math.floor((pull * (k + 2)) / 3));
      const sc = k === top ? wsc : wlo;
      const cap = k === top ? 2400 : 1200;
      LT[k] = clamp(a + (((((a * sc) >> 12) - a) * pk) >> 12) + (k < 2 ? (st.EA[d] * errS) >> 12 : 0), -cap, cap);
      wob += Math.abs(LT[k]);
    }
    inside(st, tX, tY, tRX, tRY, tR & 4095, wob);
    tX = st.kx;
    tY = st.ky;
    st.X[d] += ((tX - st.X[d]) * RATE) >> 12;
    st.Y[d] += ((tY - st.Y[d]) * RATE) >> 12;
    st.RX[d] += ((clamp(tRX, 300, 4200) - st.RX[d]) * RATE) >> 12;
    st.RY[d] += ((clamp(tRY, 300, 4200) - st.RY[d]) * RATE) >> 12;
    st.DET[d] += ((tD - st.DET[d]) * RATE) >> 12;
    st.ROT[d] = (st.ROT[d] + ((wrap(tR - st.ROT[d]) * RATE) >> 12)) & 4095;
    st.HUE[d] = (st.HUE[d] + ((wrap(tH - st.HUE[d]) * RATE) >> 12)) & 4095;
    st.PRES[d] += ((tP - st.PRES[d]) * RATE) >> 12;
    st.SANG[d] = (st.SANG[d] + ((wrap(st.SANG[s] - st.SANG[d]) * RATE) >> 12)) & 4095;
    for (let k = 0; k < 4; k++) {
      st.A[d * 4 + k] += ((LT[k] - st.A[d * 4 + k]) * RATE) >> 12;
      st.P[d * 4 + k] = (st.P[d * 4 + k] + ((wrap(st.P[s * 4 + k] - st.P[d * 4 + k]) * RATE) >> 12)) & 4095;
    }
  }
}

function hands(st) {
  for (let s = NS; s < GMAX * NS; s++) {
    st.EX[s] += (st.TX[s] - st.EX[s]) >> 6;
    st.EY[s] += (st.TY[s] - st.EY[s]) >> 6;
    st.ER[s] += (st.TR[s] - st.ER[s]) >> 6;
    st.EH[s] += (st.TH[s] - st.EH[s]) >> 6;
    st.EA[s] += (st.TA[s] - st.EA[s]) >> 6;
  }
  if (--st.nextHand <= 0) {
    newHand(st, 1 + rndInt(st, GMAX - 1));
    st.nextHand = rndR(st, 450, 900);
  }
  // slips
  st.slipAcc += (((st.slip * st.slip) >> 12) * st.slip) >> 13;
  if (st.slipAcc >= 65536) {
    st.slipAcc -= 65536;
    const g = 1 + rndInt(st, st.G - 1);
    const i = rndInt(st, NS);
    const s = g * NS + i;
    const k = rndInt(st, 10);
    const len = rndR(st, 150, 390);
    if (st.SLT[s] === 0) {
      st.SLT[s] = len;
      st.SLK[s] = k < 4 ? 0 : k < 7 ? 1 : 2;
    }
  }
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NS; i++) {
    newShape(st, i);
    st.PRES[i] = 4096;
  }
  moveOriginal(st);
  // every frame starts as the original
  for (let g = 1; g < GMAX; g++) {
    for (let i = 0; i < NS; i++) {
      const d = g * NS + i;
      st.X[d] = st.X[i];
      st.Y[d] = st.Y[i];
      st.RX[d] = st.RX[i];
      st.RY[d] = st.RY[i];
      st.ROT[d] = st.ROT[i];
      st.HUE[d] = st.HUE[i];
      st.DET[d] = st.DET[i];
      st.SANG[d] = st.SANG[i];
      st.PRES[d] = st.PRES[i];
      for (let k = 0; k < 4; k++) {
        st.A[d * 4 + k] = st.A[i * 4 + k];
        st.P[d * 4 + k] = st.P[i * 4 + k];
      }
    }
    newHand(st, g);
    for (let i = 0; i < NS; i++) {
      const d = g * NS + i;
      st.EX[d] = st.TX[d];
      st.EY[d] = st.TY[d];
      st.ER[d] = st.TR[d];
      st.EH[d] = st.TH[d];
      st.EA[d] = st.TA[d];
    }
  }
  st.nextRep = rndR(st, 200, 400);
  st.nextHand = rndR(st, 300, 600);
}

function step(st) {
  moveOriginal(st);
  hands(st);
  for (let g = 1; g < GMAX; g++) copyFrame(st, g);
}

function readKnobs(st, kv) {
  st.k1 = clamp(Math.floor(kv[0] * 4096), 0, 12288);
  st.G = 3 + clamp(Math.floor(kv[1] + 0.5), 0, 5);
  st.fh = Math.floor((H - GAP * (st.G - 1)) / st.G);
  st.u = st.fh < UCAP ? st.fh : UCAP;
  st.care = clamp(Math.floor((kv[2] + 1) * 2048), 0, 4096);
  st.slip = clamp(Math.floor((kv[3] + 1) * 2048), 0, 4096);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// ---- drawing ----

// the outline of shape s in a frame whose top row is y0 and height fh, into place n of VX, VY (16ths of an LED)
function outline(st, s, n, y0, fh, u16) {
  const pr = st.PRES[s];
  const grow = 2048 + (pr >> 1);
  const rx16 = (((st.RX[s] * u16) >> 12) * grow) >> 12;
  const ry16 = (((st.RY[s] * u16) >> 12) * grow) >> 12;
  const cx = st.X[s] >> 2;
  const cy = y0 * 16 + fh * 8 + ((st.Y[s] * fh * 16) >> 12);
  const cr = cosA(st.ROT[s]);
  const sr = sinA(st.ROT[s]);
  let ymin = 1 << 20;
  let ymax = -(1 << 20);
  for (let j = 0; j < NV; j++) {
    const th = j * (4096 / NV);
    let rho = 4096;
    for (let k = 0; k < 4; k++) rho += (st.A[s * 4 + k] * cosA((k + 2) * th + st.P[s * 4 + k])) >> 15;
    if (rho < 1200) rho = 1200;
    const lx = (((rho * rx16) >> 12) * cosA(th)) >> 15;
    const ly = (((rho * ry16) >> 12) * sinA(th)) >> 15;
    const vx = cx + ((lx * cr - ly * sr) >> 15);
    const vy = cy + ((lx * sr + ly * cr) >> 15);
    st.VX[n * NV + j] = vx;
    st.VY[n * NV + j] = vy;
    if (vy < ymin) ymin = vy;
    if (vy > ymax) ymax = vy;
  }
  st.OY0[n] = ymin;
  st.OY1[n] = ymax;
  st.OCX[n] = cx;
  st.OCY[n] = cy;
}

// sort the first n of a list of crossings and add the cover between each pair into COV, keeping the LEDs touched
function spans(st, L, n) {
  const { COV } = st;
  for (let a = 1; a < n; a++) {
    const v = L[a];
    let b = a - 1;
    while (b >= 0 && L[b] > v) {
      L[b + 1] = L[b];
      b--;
    }
    L[b + 1] = v;
  }
  for (let a = 0; a + 1 < n; a += 2) {
    const xs = L[a] < 0 ? 0 : L[a];
    const xe = L[a + 1] > 1024 ? 1024 : L[a + 1];
    if (xs >= xe) continue;
    const p0 = xs >> 4;
    const p1 = (xe - 1) >> 4;
    if (p0 < st.cx0) st.cx0 = p0;
    if (p1 > st.cx1) st.cx1 = p1;
    if (p0 === p1) COV[p0] += xe - xs;
    else {
      COV[p0] += 16 - (xs & 15);
      COV[p1] += ((xe - 1) & 15) + 1;
      for (let p = p0 + 1; p < p1; p++) COV[p] += 16;
    }
  }
}

// outline o's cover of the two sub-rows at Ya and Yb (16ths) into COV, LEDs cx0..cx1
function coverRow(st, o, Ya, Yb) {
  const { VX, VY, XS, XT } = st;
  const b0 = o * NV;
  let na = 0;
  let nb = 0;
  for (let j = 0; j < NV; j++) {
    const j2 = j === NV - 1 ? 0 : j + 1;
    let xa = VX[b0 + j];
    let ya = VY[b0 + j];
    let xb = VX[b0 + j2];
    let yb = VY[b0 + j2];
    if (ya === yb) continue;
    if (ya > yb) {
      const tx = xa;
      xa = xb;
      xb = tx;
      const ty = ya;
      ya = yb;
      yb = ty;
    }
    if (Yb < ya || Ya >= yb) continue;
    if (Ya >= ya && na < 16) XS[na++] = xa + fdiv((Ya - ya) * (xb - xa), yb - ya);
    if (Yb < yb && nb < 16) XT[nb++] = xa + fdiv((Yb - ya) * (xb - xa), yb - ya);
  }
  st.cx0 = W;
  st.cx1 = -1;
  spans(st, XS, na);
  spans(st, XT, nb);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const G = st.G;
  const fh = Math.floor((H - GAP * (G - 1)) / G);
  const top = (H - (G * fh + GAP * (G - 1))) >> 1;
  const u16 = (fh < UCAP ? fh : UCAP) * 16;
  const { COV, ORD, RR, RG, RB } = st;
  // the dark rows above, between and below the frames
  for (let y = 0; y < H; y++) {
    const r = y - top;
    if (r >= 0 && r < G * (fh + GAP) - GAP && r % (fh + GAP) < fh) continue;
    for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
  }
  for (let g = 0; g < G; g++) {
    const y0 = top + g * (fh + GAP);
    const o = g * NS;
    // biggest first
    for (let i = 0; i < NS; i++) ORD[i] = i;
    for (let a = 1; a < NS; a++) {
      const v = ORD[a];
      const sv = st.RX[o + v] * st.RY[o + v];
      let b = a - 1;
      while (b >= 0 && st.RX[o + ORD[b]] * st.RY[o + ORD[b]] < sv) {
        ORD[b + 1] = ORD[b];
        b--;
      }
      ORD[b + 1] = v;
    }
    for (let n = 0; n < NS; n++) outline(st, o + ORD[n], n, y0, fh, u16);
    const { OY0, OY1, OCX, OCY } = st;
    for (let y = y0; y < y0 + fh; y++) {
      for (let x = 0; x < W; x++) {
        RR[x] = 20;
        RG[x] = 17;
        RB[x] = 28;
      }
      const Ya = y * 16 + 4;
      const Yb = y * 16 + 12;
      for (let n = 0; n < NS; n++) {
        const s = o + ORD[n];
        // a shape coming or going stays faint until it is nearly whole, so it never sits half lit like a smudge
        const pr = (st.PRES[s] * st.PRES[s]) >> 12;
        if (pr < 64) continue;
        if (Yb < OY0[n] || Ya >= OY1[n]) continue;
        coverRow(st, n, Ya, Yb);
        const hq = (st.HUE[s] >> 4) * 3;
        const ir = INK[hq];
        const ig = INK[hq + 1];
        const ib = INK[hq + 2];
        const sa = (st.SANG[s] + st.ROT[s]) & 4095;
        const dxs = cosA(sa);
        const dys = sinA(sa);
        const det = st.DET[s];
        const py = y * 16 + 8 - OCY[n];
        for (let x = st.cx0; x <= st.cx1; x++) {
          const c = COV[x];
          if (c === 0) continue;
          COV[x] = 0;
          const a = (c * 8 * pr) >> 12;
          const proj = ((x * 16 + 8 - OCX[n]) * dxs + py * dys) >> 15;
          const m = 256 - ((det * STR[proj & 63]) >> 13);
          RR[x] += ((((ir * m) >> 8) - RR[x]) * a) >> 8;
          RG[x] += ((((ig * m) >> 8) - RG[x]) * a) >> 8;
          RB[x] += ((((ib * m) >> 8) - RB[x]) * a) >> 8;
        }
      }
      for (let x = 0; x < W; x++) display.setPixel(x, y, RR[x], RG[x], RB[x]);
    }
  }
}
