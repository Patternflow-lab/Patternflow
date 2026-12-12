// ===== Patternflow pattern =====
// Title:   Dropped Stitch
// Family:  textile
// Idea:    A fabric is knitted back and forth one stitch at a time from a single variegated yarn, so its colours are the yarn's own sequence folded row by row into stripes, argyle or speckle, and because every stitch hangs from the one above it a stitch that slips lets its whole column run down into a ladder of loose strands until a lifeline catches it and a hook climbs back up and latches it.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 434; the colours are what knitters call colour pooling of a hand-dyed yarn
// Round:   434
// ===============================
// @matrix 64x128
// @knobs Stitch=0..3, Snags=0..4, Lifeline=-1..1, Repeat=-1..1
//
// Knob 1: Stitch. What the needle makes of each new row: smooth stockinette V's at 0, ribs of two knit and two purl columns at 1, single ribs at 2 and ridged garter at 3, so the cloth changes from the top down as it grows.
// Knob 2: Snags. How often a stitch slips under the needle, never at 0 so the cloth stays whole, every 2.4 s on average at 2, when the one hook keeps up, and every 0.6 s at 4, when it cannot and the ladders stay open as the cloth moves down.
// Knob 3: Lifeline. How often a contrasting thread is run through a row, none at -1 so every run reaches the bottom, about every twelfth row at 0 and every fourth row at 1 so runs are caught after a stitch or three, each one a row or two sooner or later than the spacing.
// Knob 4: Repeat. How long the yarn's colour repeat is against the width of the cloth, short enough to speckle at -1, just over two rows at 0 so the colours lean into argyle, and six rows long at 1 so they lie in waved stripes.

const W = 64;
const H = 128;
const SW = 6; // a stitch is six LEDs wide
const RH = 5; // and a row five LEDs high
const EXT = 3; // a V's tip reaches three LEDs into the row below
const N = 11; // stitches in a row: 66 LEDs, one cut at each side
const RING = 32; // rows kept
const STITCH = 72727; // microseconds a stitch: eleven in 0.8 s
const DROP = 200000; // then the cloth drops a row in 0.2 s
const TOP = 2; // the needle takes the top two LEDs
const RUN = 60000; // a run frees a stitch every 60 ms
const MEND = 170000; // the hook latches one every 170 ms
const HOLD = 900000; // a caught ladder shows for at least 0.9 s before the hook comes
const MAXL = 16; // ladders at once
const WARM = 1200; // steps of 1/30 s run before the first frame
const BACK = 40; // the dim between the legs, out of 256 of the yarn

// a V, a purl bump, a ladder's rung and the lifeline, 8 rows of 6: coverage A and lit share M, out of 255
const KA = [248, 255, 113, 113, 255, 248, 205, 255, 163, 163, 255, 205, 156, 255, 205, 205, 255, 156, 106, 255, 255, 255, 255, 106, 64, 255, 255, 255, 255, 64, 14, 255, 255, 255, 255, 14, 0, 227, 255, 255, 227, 0, 0, 177, 255, 255, 177, 0];
const KM = [183, 211, 70, 63, 189, 164, 146, 215, 111, 100, 193, 132, 93, 232, 134, 120, 209, 84, 67, 212, 193, 173, 191, 60, 34, 200, 207, 187, 180, 30, 5, 202, 203, 184, 182, 4, 0, 143, 208, 187, 129, 0, 0, 76, 154, 139, 68, 0];
const PA = [0, 21, 85, 85, 21, 0, 163, 255, 255, 255, 255, 163, 255, 255, 255, 255, 255, 255, 241, 255, 78, 78, 255, 241, 92, 255, 42, 42, 255, 92, 28, 85, 14, 14, 85, 28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const PM = [0, 9, 40, 45, 9, 0, 103, 175, 204, 188, 177, 108, 207, 203, 182, 194, 204, 192, 143, 106, 31, 32, 100, 155, 29, 81, 13, 13, 81, 29, 8, 27, 4, 4, 27, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const RA = [0, 0, 0, 0, 0, 0, 205, 142, 106, 106, 142, 205, 227, 255, 255, 255, 255, 227, 0, 35, 78, 78, 35, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const RM = [0, 0, 0, 0, 0, 0, 168, 98, 75, 68, 109, 152, 169, 221, 217, 221, 210, 185, 0, 18, 46, 49, 18, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const TA = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 85, 85, 85, 85, 85, 85, 255, 255, 255, 255, 255, 255, 42, 42, 42, 42, 42, 42, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const TM = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 63, 63, 63, 63, 63, 63, 239, 239, 239, 239, 239, 239, 23, 23, 23, 23, 23, 23, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const THREAD = [236, 228, 214]; // the lifeline's cotton
// a live loop of the row below, hanging on the needle until it is knitted, 5 rows of 6
const LA = [40, 200, 255, 255, 200, 40, 120, 255, 120, 120, 255, 120, 60, 255, 30, 30, 255, 60, 40, 255, 0, 0, 255, 40, 60, 255, 20, 20, 255, 60];
const LM = [20, 150, 230, 230, 150, 20, 60, 190, 70, 70, 190, 60, 30, 170, 15, 15, 170, 30, 20, 160, 0, 0, 160, 20, 30, 170, 10, 10, 170, 30];

// skeins: four dyes each, evened so that each averages about the same brightness on the cloth
const CWAYS = 7;
// a dark, a middle, a light and an accent, in that order along the repeat; the dark and the light
// are far apart, so the pooled figure still reads where the stitches blur
const CW = [
  // harbour: deep teal, sea glass, cream, coral
  [12, 100, 124, 60, 170, 150, 250, 238, 210, 255, 104, 80],
  // plum: aubergine, rose, blush, gold
  [100, 22, 110, 210, 70, 130, 255, 214, 200, 255, 190, 50],
  // ember: oxblood, rust, honey, cream
  [106, 16, 24, 220, 90, 30, 255, 206, 110, 250, 236, 214],
  // moss: forest, moss, mustard, sky
  [40, 122, 60, 130, 180, 50, 250, 220, 90, 120, 200, 250],
  // ink: navy, cobalt, ice, violet
  [18, 26, 104, 40, 104, 220, 220, 240, 255, 160, 90, 250],
  // rose: wine, coral, blush, mint
  [104, 12, 50, 240, 100, 100, 255, 222, 210, 110, 230, 180],
  // sunflower: umber, gold, cream, cobalt
  [110, 56, 16, 235, 160, 25, 255, 240, 180, 40, 90, 230],
];
const SEG = [27525, 36700, 58982]; // where the four dyes meet in a repeat, Q16: a long dark run (0.42) and a long light one (0.34), each led in by a shorter one
const BLEND = 2300; // how far a dye bleeds into the next, Q16

// Repeat: the yarn's colour repeat over two rows' worth of stitches, Q12, at nine points of the knob
const RATIO = [1229, 1720, 2376, 3277, 4424, 5734, 7578, 9830, 12288];

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256); // pi/2 in Q24
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
const rndInt = (n) => (((rnd32() >>> 16) * n) >>> 16);

// stitch flags
const KNITTED = 1;
const PURL = 2;
const DROPPED = 4;
const HOT = 8; // the rung a run has just freed

function newState() {
  const st = {
    col: new Uint8Array(RING * N * 3),
    typ: new Uint8Array(RING * N),
    life: new Uint8Array(RING),
    kact: 64, // the row on the needle
    c: 0, // stitches knitted into it
    tin: 0, // microseconds into the next stitch
    td: -1, // microseconds into the drop after a row, or -1 while knitting
    clk: 0,
    s: 0, // where the yarn is in its colour repeat, 1/256 stitch
    rep: 5632, // the repeat, 1/256 stitch
    seg: new Int32Array(3),
    cw: 0,
    skein: 0, // rows left in this skein
    snagT: 0,
    hookT: 0, // the hook's pause before it takes up the next ladder
    ten: 0, // the hand's tension: yarn a stitch over 256, plus or minus
    tgt: 0, // the tension it is drifting to
    tleft: 0, // rows before it drifts somewhere else
    lsince: 0, // rows since the last lifeline
    lj: 256, // how late the next one comes, Q8 of the spacing
    lw: new Int32Array(MAXL),
    ltop: new Int32Array(MAXL),
    lfront: new Int32Array(MAXL),
    lstate: new Int32Array(MAXL), // 0 none, 1 running, 2 caught and waiting for the hook, 3 mending
    ltim: new Int32Array(MAXL),
    nl: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    warm: false,
  };
  st.cw = rndInt(CWAYS);
  st.skein = 60 + rndInt(60);
  st.s = rndInt(5632);
  newRepeat(st);
  st.snagT = 1000000 + rndInt(2000) * 1000;
  startRow(st);
  return st;
}

function newRepeat(st) {
  for (let i = 0; i < 3; i++) st.seg[i] = SEG[i] - 5000 + rndInt(10000);
}

function ratioOf(k4) {
  // k4 in Q12, -4096..4096, over nine points 1024 apart
  const t = k4 + 4096;
  let i = t >> 10;
  if (i > 7) i = 7;
  const f = t - (i << 10);
  return RATIO[i] + (((RATIO[i + 1] - RATIO[i]) * f) >> 10);
}

function startRow(st) {
  const slot = st.kact % RING;
  for (let w = 0; w < N; w++) st.typ[slot * N + w] = 0;
  // the hand loosens and tightens every 6 to 17 rows, by up to a sixth of a stitch's yarn, and the
  // pooling bends with it: a steady argyle turns to stripes and back
  if (--st.tleft <= 0) {
    st.tgt = rndInt(81) - 40;
    st.tleft = 6 + rndInt(12);
  }
  st.ten += (st.tgt - st.ten) >> 2;
  // a lifeline every sp rows or so, a little sooner or later each time
  let sp = 0;
  if (st.k3 >= -3686) sp = 4 + (((4096 - st.k3) * 16) >> 13);
  st.lsince++;
  if (sp > 0 && st.lsince * 256 >= sp * st.lj) {
    st.life[slot] = 1;
    st.lsince = 0;
    st.lj = 192 + rndInt(129);
  } else st.life[slot] = 0;
  st.skein--;
  if (st.skein <= 0) {
    st.cw = (st.cw + 1 + rndInt(CWAYS - 1)) % CWAYS;
    st.skein = 60 + rndInt(60);
  }
  st.rep = (((2 * N * 256) * ratioOf(st.k4)) >> 12);
}

function stitchType(st, w) {
  const k1 = st.k1;
  if (k1 === 1) return (w & 3) < 2 ? 0 : PURL;
  if (k1 === 2) return w & 1 ? PURL : 0;
  if (k1 === 3) return st.kact & 1 ? PURL : 0;
  return 0;
}

function knitStitch(st) {
  const slot = st.kact % RING;
  const w = st.kact & 1 ? N - 1 - st.c : st.c;
  const i = slot * N + w;
  // the dye at this point of the repeat
  const f = Math.floor((st.s * 65536) / st.rep);
  const sg = st.seg;
  const k = f < sg[0] ? 0 : f < sg[1] ? 1 : f < sg[2] ? 2 : 3;
  const start = k === 0 ? 0 : sg[k - 1];
  const p = k === 0 ? 3 : k - 1;
  const d = f - start;
  const cw = CW[st.cw];
  const heather = 236 + rndInt(20);
  for (let ch = 0; ch < 3; ch++) {
    let v = cw[k * 3 + ch];
    if (d < BLEND) {
      const m = ((BLEND - d) * 128) / BLEND | 0; // up to half the last dye at the seam
      v = (v * (256 - m) + cw[p * 3 + ch] * m) >> 8;
    }
    st.col[i * 3 + ch] = (v * heather) >> 8;
  }
  st.typ[i] = KNITTED | stitchType(st, w);
  // the yarn moves on by one stitch, more or less by the hand's tension and a small wobble in it
  const a = (st.clk >>> 15) & 1023;
  const b = (((st.clk >>> 14) * 3) >>> 2) & 1023;
  const len = 256 + st.ten + ((SIN[a] * 6 + SIN[b] * 4) >> 14);
  st.s += len;
  if (st.s >= st.rep) {
    st.s -= st.rep;
    if (st.s >= st.rep) st.s = 0;
    newRepeat(st);
  }
  st.c++;
  if (st.c === N) {
    st.c = 0;
    st.kact++;
    st.td = 0;
    startRow(st);
  }
}

function alive(st, k) {
  return k <= st.kact && k > st.kact - RING;
}

function snag(st) {
  if (st.nl >= MAXL) return;
  // a stitch slips in the last few rows under the needle, and runs down from there
  const k = st.kact - 1 - rndInt(6);
  const w = rndInt(N);
  const slot = k % RING;
  const i = slot * N + w;
  if (st.life[slot] || !(st.typ[i] & KNITTED) || st.typ[i] & DROPPED) return;
  st.typ[i] |= DROPPED | HOT;
  const j = st.nl++;
  st.lw[j] = w;
  st.ltop[j] = k;
  st.lfront[j] = k;
  st.lstate[j] = 1;
  st.ltim[j] = 0;
}

function removeLadder(st, j) {
  const last = st.nl - 1;
  st.lw[j] = st.lw[last];
  st.ltop[j] = st.ltop[last];
  st.lfront[j] = st.lfront[last];
  st.lstate[j] = st.lstate[last];
  st.ltim[j] = st.ltim[last];
  st.nl--;
}

function step(st, us) {
  st.clk = (st.clk + us) >>> 0;
  let rem = us;
  while (rem > 0) {
    if (st.td >= 0) {
      const d = rem < DROP - st.td ? rem : DROP - st.td;
      st.td += d;
      rem -= d;
      if (st.td >= DROP) st.td = -1;
    } else {
      const d = rem < STITCH - st.tin ? rem : STITCH - st.tin;
      st.tin += d;
      rem -= d;
      if (st.tin >= STITCH) {
        st.tin = 0;
        knitStitch(st);
      }
    }
  }
  // slips
  st.snagT -= us;
  if (st.snagT <= 0) {
    if (st.k2 > 0) {
      snag(st);
      // a mean wait of 9.6 s over Snags squared: 9.6 s at 1, 2.4 s at 2, 0.6 s at 4, spread from a
      // quarter to 1.75 of it
      const q = st.k2 >> 4;
      let mean = Math.floor(629145600 / (q * q + 1)); // ms
      if (mean > 600000) mean = 600000;
      st.snagT += ((mean * (256 + rndInt(1536))) >> 10) * 1000;
    } else st.snagT = 500000;
    if (st.snagT < 50000) st.snagT = 50000;
  }
  // ladders
  for (let j = 0; j < st.nl; j++) {
    const w = st.lw[j];
    if (!alive(st, st.ltop[j])) {
      removeLadder(st, j);
      j--;
      continue;
    }
    if (st.lstate[j] === 1) {
      st.ltim[j] += us;
      while (st.ltim[j] >= RUN && st.lstate[j] === 1) {
        st.ltim[j] -= RUN;
        const next = st.lfront[j] - 1;
        const fi = (st.lfront[j] % RING) * N + w;
        if (!alive(st, next) || st.life[next % RING] || st.typ[(next % RING) * N + w] & DROPPED || !(st.typ[(next % RING) * N + w] & KNITTED)) {
          st.typ[fi] &= ~HOT;
          st.lstate[j] = 2;
          st.ltim[j] = 0;
        } else {
          st.typ[fi] &= ~HOT;
          st.typ[(next % RING) * N + w] |= DROPPED | HOT;
          st.lfront[j] = next;
        }
      }
    } else if (st.lstate[j] === 2) {
      st.ltim[j] += us;
    } else {
      st.ltim[j] += us;
      while (st.ltim[j] >= MEND && st.lstate[j] === 3) {
        st.ltim[j] -= MEND;
        const k = st.lfront[j];
        if (alive(st, k)) st.typ[(k % RING) * N + w] &= ~(DROPPED | HOT);
        st.lfront[j] = k + 1;
        if (st.lfront[j] > st.ltop[j]) st.lstate[j] = 0;
      }
      if (st.lstate[j] === 0) {
        removeLadder(st, j);
        j--;
        st.hookT = 300000 + rndInt(700) * 1000;
      }
    }
  }
  // one hook: it latches one ladder at a time, the one that has waited longest, so when the
  // snags come faster than it mends them, the ladders stay open
  st.hookT -= us;
  if (st.hookT < 0) st.hookT = 0;
  let busy = false;
  let pick = -1;
  for (let j = 0; j < st.nl; j++) {
    if (st.lstate[j] === 3) busy = true;
    else if (st.lstate[j] === 2 && st.ltim[j] >= HOLD && (pick < 0 || st.ltim[j] > st.ltim[pick])) pick = j;
  }
  if (!busy && pick >= 0 && st.hookT === 0) {
    st.lstate[pick] = 3;
    st.ltim[pick] = 0;
    if (!alive(st, st.lfront[pick])) st.lfront[pick] = st.kact - RING + 1;
  }
}

export function setup(params) {
  params.st = newState();
}

function readKnobs(st, kv) {
  let k1 = Math.floor(kv[0] * 4096);
  if (k1 < 0) k1 = 0;
  if (k1 > 12288) k1 = 12288;
  st.k1 = (k1 + 2048) >> 12;
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    for (let k = 0; k < WARM; k++) step(st, 33333);
  }
  step(st, us);
}

// one LED row of the cloth, fabric row zi, into R, G, B
const RR = new Int32Array(W);
const GG = new Int32Array(W);
const BB = new Int32Array(W);
function fabricRow(st, zi) {
  const k = Math.floor(zi / RH);
  const v = (k + 1) * RH - 1 - zi;
  const has = alive(st, k);
  const slot = k % RING;
  const up = v < EXT && alive(st, k + 1);
  const uslot = (k + 1) % RING;
  const life = has && st.life[slot];
  const needle = k === st.kact;
  const dslot = (k + RING - 1) % RING;
  const ov = v * SW;
  const ou = (v + RH) * SW;
  // stitch by stitch: what a stitch is and its colours once, then its six LEDs
  for (let w = 0; w < N; w++) {
    const x0 = w * SW - 1; // the stitches sit one LED left, so the edge cuts one on each side
    const ua = x0 < 0 ? -x0 : 0;
    const ub = x0 + SW > W ? W - x0 : SW;
    let own = false;
    let A = KA;
    let M = KM;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    let br = 0;
    let bg = 0;
    let bb = 0;
    if (has) {
      const i = slot * N + w;
      const t = st.typ[i];
      if (needle && !(t & KNITTED)) {
        // not knitted yet: the loop of the stitch below still on the needle
        const i3 = dslot * N + w;
        if ((st.typ[i3] & (KNITTED | DROPPED)) === KNITTED) {
          own = true;
          A = LA;
          M = LM;
          cr = st.col[i3 * 3];
          cg = st.col[i3 * 3 + 1];
          cb = st.col[i3 * 3 + 2];
        }
      } else if (t & KNITTED) {
        own = true;
        cr = st.col[i * 3];
        cg = st.col[i * 3 + 1];
        cb = st.col[i * 3 + 2];
        if (t & DROPPED) {
          A = RA;
          M = RM;
          if (t & HOT) {
            cr = 255 - (((255 - cr) * 96) >> 8);
            cg = 255 - (((255 - cg) * 96) >> 8);
            cb = 255 - (((255 - cb) * 96) >> 8);
          }
        } else {
          br = (cr * BACK) >> 8;
          bg = (cg * BACK) >> 8;
          bb = (cb * BACK) >> 8;
          if (t & PURL) {
            A = PA;
            M = PM;
          }
          if (needle) {
            // a stitch flashes pale as it comes off the needle's point
            const ord = st.kact & 1 ? N - 1 - w : w;
            const age = (st.c - 1 - ord) * STITCH + st.tin;
            if (age < 300000) {
              const lift = (300000 - age) >> 11; // up to 146
              cr += ((255 - cr) * lift) >> 8;
              cg += ((255 - cg) * lift) >> 8;
              cb += ((255 - cb) * lift) >> 8;
            }
          }
        }
      }
    }
    // the tip of the V above, if the stitch above is a plain knit one
    let tip = false;
    let tr = 0;
    let tg = 0;
    let tb = 0;
    if (up) {
      const i2 = uslot * N + w;
      if ((st.typ[i2] & (KNITTED | PURL | DROPPED)) === KNITTED) {
        tip = true;
        tr = st.col[i2 * 3];
        tg = st.col[i2 * 3 + 1];
        tb = st.col[i2 * 3 + 2];
      }
    }
    for (let u = ua; u < ub; u++) {
      let r = 0;
      let g = 0;
      let b = 0;
      if (own) {
        const o = ov + u;
        const a = A[o];
        const m = M[o];
        r = (cr * m + br * (255 - a)) >> 8;
        g = (cg * m + bg * (255 - a)) >> 8;
        b = (cb * m + bb * (255 - a)) >> 8;
        if (life) {
          const ta = TA[o];
          const tm = TM[o];
          r = (THREAD[0] * tm + r * (255 - ta)) >> 8;
          g = (THREAD[1] * tm + g * (255 - ta)) >> 8;
          b = (THREAD[2] * tm + b * (255 - ta)) >> 8;
        }
      }
      if (tip) {
        const a2 = KA[ou + u];
        const m2 = KM[ou + u];
        r = (tr * m2 + r * (255 - a2)) >> 8;
        g = (tg * m2 + g * (255 - a2)) >> 8;
        b = (tb * m2 + b * (255 - a2)) >> 8;
      }
      RR[x0 + u] = r;
      GG[x0 + u] = g;
      BB[x0 + u] = b;
    }
  }
}

const R2 = new Int32Array(W);
const G2 = new Int32Array(W);
const B2 = new Int32Array(W);

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  // where the top of the panel is in the cloth, 1/256 LED: the needle row hangs just under the
  // needle, and after a row the cloth eases down by one row
  let ptop = (st.kact + 1) * RH * 256 + TOP * 256;
  if (st.td >= 0) {
    const e = Math.floor((st.td * 256) / DROP);
    const sm = (e * e * (768 - 2 * e)) >> 16;
    ptop -= RH * 256 - ((RH * 256 * sm) >> 8);
  }
  for (let y = TOP; y < H; y++) {
    const zq = ptop - y * 256 - 256;
    const za = zq >> 8;
    const fr = zq & 255;
    fabricRow(st, za);
    if (fr) {
      // while the cloth drops, each LED row lies between two of the cloth's
      R2.set(RR);
      G2.set(GG);
      B2.set(BB);
      fabricRow(st, za + 1);
      for (let x = 0; x < W; x++) {
        RR[x] = (R2[x] * (256 - fr) + RR[x] * fr) >> 8;
        GG[x] = (G2[x] * (256 - fr) + GG[x] * fr) >> 8;
        BB[x] = (B2[x] * (256 - fr) + BB[x] * fr) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const r = RR[x];
      const g = GG[x];
      const b = BB[x];
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  // the needle, steel, brightest where the next stitch is being made
  const wn = st.td >= 0 ? -1 : st.kact & 1 ? N - 1 - st.c : st.c;
  const xn = wn * SW + 2;
  for (let x = 0; x < W; x++) {
    let d = x - xn;
    if (d < 0) d = -d;
    const glint = wn < 0 || d > 7 ? 0 : (7 - d) * 12;
    display.setPixel(x, 0, 96 + glint, 100 + glint, 112 + glint);
    display.setPixel(x, 1, 168 + glint, 174 + glint, 186 + glint > 255 ? 255 : 186 + glint);
  }
  // the hook, silver, its tip in the stitch it is latching
  for (let j = 0; j < st.nl; j++) {
    if (st.lstate[j] !== 3) continue;
    const k = st.lfront[j];
    const yt = ((ptop - (k + 1) * RH * 256) >> 8) + 2;
    const x0 = st.lw[j] * SW + 1;
    for (let d = 0; d < 11; d++) {
      const y = yt - d;
      if (y < 0 || y >= H) continue;
      const shade = d === 0 ? 255 : 220 - d * 8;
      if (x0 >= 0 && x0 < W) display.setPixel(x0, y, (shade * 210) >> 8, (shade * 214) >> 8, (shade * 224) >> 8);
      if (d > 0 && x0 + 1 < W) display.setPixel(x0 + 1, y, (shade * 150) >> 8, (shade * 156) >> 8, (shade * 170) >> 8);
    }
    if (yt + 1 < H && yt + 1 >= 0 && x0 + 1 < W) display.setPixel(x0 + 1, yt + 1, 230, 234, 244);
  }
}
