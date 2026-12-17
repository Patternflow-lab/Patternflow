// ===== Patternflow pattern =====
// Title:   Cold Light
// Family:  lightsticks
// Idea:    A heap of chemical light sticks on a dark floor, seen from above: every few seconds an unseen hand bends one until the glass vial inside cracks, the light starts at the crack and creeps along the tube in streaks, pools on the floor around it in its own colour and lights the unlit sticks beside it from outside, and over the next minute it fades to a dim husk that is pulled out of the heap while a fresh stick is tossed in.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 572; the chemical light stick (a peroxide vial inside a tube of oxalate ester and dye, bent to crack the glass, brighter and shorter-lived when warm), from memory
// Round:   572
// ===============================
// @matrix 64x128
// @knobs Curl=-1..1, Sticks=0..4, Shake=-1..1, Chill=-1..1
//
// Knob 1: Curl. What kind of sticks lie in the heap: at -1 every one is a fat straight stick, 5 LED across and 48 long; in the middle, the opening, about half are thin, 2 LED across and 66 long, and each thin one is curved by its own amount, from straight to a closed ring; at 1 every stick is a thin bracelet closed into a ring about 21 LED wide.
// Knob 2: Sticks. How many lie on the floor: 6 at 0, 10 at 1, 16 at 2 (the opening), 22 at 3 and 30 at 4. A stick lasts longer the more there are, so about the same share of the heap is lit.
// Knob 3: Shake. How well the hand shakes a stick after cracking it. At -1 hardly at all: the light creeps 1.5 LED a second and stops an eighth to half of the way to each end, in deep streaks. In the middle, the opening, it creeps 6 LED a second and reaches most of the way. At 1 it runs the whole stick in about two seconds and the streaks mix out in about two more.
// Knob 4: Chill. How warm the room is. Cold at -1, the light is two thirds as bright, lasts twice as long and pools tight around the stick, about 8 LED out. Warm at 1, it is a third brighter, lasts half as long and the pool reaches about 32 LED out; the opening sits a little warm of the middle, at 16.
//
// The heap. The panel is the floor seen from above, dark but for the sticks. Each stick is a centre line walked out from its middle in steps of about 2 LED, every step stamped as a short slab with a round cap at either end, and each LED keeps the two sticks at the top of the heap over it, the top one and the one just under it, with how far it is from each centre line and where along each it is. A lit stick's own light comes through its round wall, brightest along the middle; a lit stick under another shows through at about half. Unlit sticks are clear plastic: most of the light around them passes through, a little lights their dye, and their curved sides catch it as a pale rim. Each lit stick sheds its light from its centre line onto a floor grid of 4 LED cells, which is blurred twice and bent down at the faint end so stray spill goes dark, and both the floor and the tubes read it.
//
// The crack. Every 2.5 to 5.5 s the hand picks up a fresh stick, bends it until the vial cracks at some point along it, and lays it back on top of the heap up to 4 LED off where it was. The crack flashes white for half a second, the bend shows for a moment and relaxes to a slight kink, and the light starts there and creeps toward both ends, each front with a bright head while it is on its way and ragged streaks behind it where the activator has not mixed. At the opening the light falls by e about every 17 s, and when it is down to 7 % the stick is spent, a dim husk that goes dark over 5 s. 4 to 9 s after that the hand pulls it out over the others toward the nearest edge and tosses a fresh one in from 110 LED away, turning as it lands. The dyes are dealt from a shuffled deck of ten: three green, two pink, two blue and one each of yellow, orange and violet. The heap runs for 75 s before the first frame and the first crack comes at 1.2 s.
//
// The device twin, cold-light.h, draws the same frames: positions are Q8 LED, angles 65536 to a turn, the sine is an integer Bhaskara table, every random draw is one 32-bit number, and nothing in the frame loop calls libm.

const W = 64;
const H = 128;
const HW = 16;              // the floor's light is gathered on a grid of 4 LED cells
const HH = 32;
const MAXS = 34;            // slots: thirty on the floor and a few on their way out
const COUNTS = [6, 10, 16, 22, 30];
const NB = 32;              // a stick's length is kept in 32 bins
const STEP_US = 16667;      // the heap is stepped at 60 Hz
const PREWARM = 4500;       // 75 s of steps before the first frame
const KMAX = 7282;          // a bend at the crack, 40 degrees
const SPENT = 87040;        // a stick is spent when its glow is down to 7 %, Q8 index of the fade table
const FLASH_US = 500000;
const DYE = [
  [60, 255, 70],   // green
  [200, 255, 40],  // yellow
  [255, 110, 10],  // orange
  [255, 40, 140],  // pink
  [30, 150, 255],  // blue
  [140, 60, 255],  // violet
];
const PICK = [0, 0, 0, 1, 2, 3, 3, 4, 4, 5];

// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023];
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];
// smoothstep, Q8
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// exp(-i/128), Q15, by repeated multiplication so both languages build the same table
const EXP = new Int32Array(1024);
EXP[0] = 32768;
for (let i = 1; i < 1024; i++) EXP[i] = (EXP[i - 1] * 65026) >> 16;
// the depth of glowing liquid across a round tube, sqrt(1 - q/256), Q8
const PROF = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  const m = (256 - q) * 256;
  let r = 0;
  while ((r + 1) * (r + 1) <= m) r++;
  PROF[q] = r;
}
const RCP = new Int32Array(16);
for (let n = 1; n < 16; n++) RCP[n] = Math.floor(65536 / n);

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (m) => (((rnd32() >>> 16) * m) >>> 16);

const NC = 64;              // each stick's colour is worked out in 64 bins, read nearest
const MAXK = 36;            // steps along a stick, at most

// how bright a round tube looks across its width, from the depth of liquid the eye looks through
const PMQ = new Int32Array(257);
for (let q = 0; q <= 256; q++) PMQ[q] = 72 + ((PROF[q] * 184) >> 8);
// floor(400 / (v + 20)), the last term of v*v/(v+20) = v - 20 + 400/(v+20), zero past 380
const KN = new Int32Array(381);
for (let v = 0; v <= 380; v++) KN[v] = Math.floor(400 / (v + 20));

function newState() {
  const I = () => new Int32Array(MAXS);
  return {
    ready: false,
    on: I(), ph: I(), mv: I(),
    x: I(), y: I(), a: I(), fx: I(), fy: I(), fa: I(), tx: I(), ty: I(), ta: I(), mt: I(), md: I(),
    col: I(), u: I(), v: I(), lv: I(), lf: I(), er: I(), el: I(), hold: I(), nzd: I(), nzo: I(),
    c: I(), eL: I(), eR: I(), age: I(), prog: I(), mx: I(), ks: I(), sp: I(),
    nz: new Int32Array(MAXS * 16),
    ord: new Int32Array(MAXS), nOrd: 0,
    n: 16, curl: 0, shake: 0, chill: 0,
    nextCrack: 0, nextHeap: 0, acc: 0,
    // the dyes come from a shuffled deck of the ten, so no colour runs on for long
    deck: new Int32Array(10), dk: 10,
    // the picture of the heap: each LED keeps the stick on top and the one just under it, with how
    // far it is from each centre line (squared, Q8 LED squared over 16) and where along each it is
    // (Q8 of 32 bins). It is stamped again only when a stick moves or changes shape
    dirty: 1, lastCurl: 999,
    ID: new Int8Array(W * H), ID2: new Int8Array(W * H),
    DD: new Uint16Array(W * H), DD2: new Uint16Array(W * H),
    SB: new Uint16Array(W * H), SB2: new Uint16Array(W * H),
    // the same picture of the still sticks at the bottom of the heap, the first baseN of ord,
    // so a frame where one stick moves stamps only that stick and the ones above it; and the
    // rows the stamping touched, rmin to rmax, and those the sticks above the base covered last
    bID: new Int8Array(W * H), bID2: new Int8Array(W * H),
    bDD: new Uint16Array(W * H), bDD2: new Uint16Array(W * H),
    bSB: new Uint16Array(W * H), bSB2: new Uint16Array(W * H),
    bOrd: new Int32Array(MAXS), baseN: 0, baseCurl: 999,
    rmin: H, rmax: -1, smin: H, smax: -1,
    // and, worked out from those once per stamping, how much of the LED each of the two covers,
    // how bright the tube is there across its width, and which colour bin it reads
    AT: new Uint8Array(W * H), AU: new Uint8Array(W * H),
    PM: new Uint16Array(W * H), PU: new Uint16Array(W * H),
    BI: new Uint16Array(W * H), BU: new Uint16Array(W * H),
    // each stick's steps, where they lie and where along the stick, for its light on the floor
    spx: new Int32Array(MAXS * MAXK), spy: new Int32Array(MAXS * MAXK), spb: new Int32Array(MAXS * MAXK),
    ns: I(), wf: I(), sr2: I(), sir: I(), si2: I(),
    // each stick's own light, bin by bin, and whether it gives any
    CR: new Int32Array(MAXS * (NC + 1)), CG: new Int32Array(MAXS * (NC + 1)), CB: new Int32Array(MAXS * (NC + 1)),
    lit: I(),
    // the light on the floor, on a grid of 4 LED cells, and one row of it between two grid rows
    HR: new Int32Array(HW * HH), HG: new Int32Array(HW * HH), HB: new Int32Array(HW * HH), HT: new Int32Array(HW * HH),
    LR: new Int32Array(HW), LG: new Int32Array(HW), LB: new Int32Array(HW),
    XR: new Int32Array(W), XG: new Int32Array(W), XB: new Int32Array(W),
  };
}

// a stick's make: its dye, whether it is a fat stick or a thin one, how it curls, how long it lasts
function makeStick(st, i) {
  st.on[i] = 1;
  st.ph[i] = 0;
  st.mv[i] = 0;
  if (st.dk >= 10) {
    for (let k = 0; k < 10; k++) st.deck[k] = PICK[k];
    for (let k = 9; k > 0; k--) {
      const j = rndi(k + 1), t = st.deck[k];
      st.deck[k] = st.deck[j];
      st.deck[j] = t;
    }
    st.dk = 0;
  }
  st.col[i] = st.deck[st.dk++];
  st.u[i] = rndi(256);
  st.v[i] = rndi(256);
  st.lv[i] = rndi(256);
  st.lf[i] = 192 + rndi(128);
  st.er[i] = rndi(256);
  st.el[i] = rndi(256);
  st.hold[i] = 4000000 + rndi(500) * 10000;
  for (let k = 0; k < 16; k++) st.nz[i * 16 + k] = rndi(256);
  st.nzd[i] = rndi(2) ? 1 : -1;
  st.nzo[i] = rndi(4096);
  // where it lies: heaped toward the middle of the floor
  st.x[i] = 8192 + (rndi(256) + rndi(256) - 256) * 24;
  st.y[i] = 16384 + (rndi(256) + rndi(256) - 256) * 52;
  st.a[i] = rndi(65536);
  st.c[i] = 0; st.eL[i] = 0; st.eR[i] = 0; st.age[i] = 0; st.prog[i] = 0; st.mx[i] = 0; st.ks[i] = 1; st.sp[i] = 0;
}

function freeSlot(st) {
  for (let i = 0; i < MAXS; i++) if (!st.on[i]) return i;
  return -1;
}

function remove(st, i) {
  st.on[i] = 0;
  st.dirty = 1;
  let k = 0;
  for (let j = 0; j < st.nOrd; j++) if (st.ord[j] !== i) st.ord[k++] = st.ord[j];
  st.nOrd = k;
}

function toss(st) {
  const i = freeSlot(st);
  if (i < 0) return;
  makeStick(st, i);
  st.tx[i] = st.x[i]; st.ty[i] = st.y[i]; st.ta[i] = st.a[i];
  const d = rndi(65536);
  st.fx[i] = st.tx[i] + ((cosA(d) * 110) >> 6);
  st.fy[i] = st.ty[i] + ((sinA(d) * 110) >> 6);
  st.fa[i] = st.ta[i] + rndi(32768) - 16384;
  st.x[i] = st.fx[i]; st.y[i] = st.fy[i]; st.a[i] = st.fa[i];
  st.mv[i] = 1;
  st.mt[i] = 0;
  st.md[i] = 800000 + rndi(300) * 1000;
  st.ord[st.nOrd++] = i;
  st.dirty = 1;
}

function pull(st, i) {
  const x = st.x[i], y = st.y[i];
  const dl = x, dr = 64 * 256 - x, dt = y, db = 128 * 256 - y;
  st.fx[i] = x; st.fy[i] = y; st.fa[i] = st.a[i];
  st.tx[i] = x; st.ty[i] = y; st.ta[i] = st.a[i];
  if (dl <= dr && dl <= dt && dl <= db) st.tx[i] = x - dl - 70 * 256;
  else if (dr <= dt && dr <= db) st.tx[i] = x + dr + 70 * 256;
  else if (dt <= db) st.ty[i] = y - dt - 70 * 256;
  else st.ty[i] = y + db + 70 * 256;
  st.mv[i] = 2;
  st.mt[i] = 0;
  st.md[i] = 600000;
  // lifted out over the others
  let k = 0;
  for (let j = 0; j < st.nOrd; j++) if (st.ord[j] !== i) st.ord[k++] = st.ord[j];
  st.ord[k] = i;
}

function crack(st, i) {
  st.ph[i] = 1;
  st.age[i] = 0;
  st.prog[i] = 0;
  st.mx[i] = 0;
  st.c[i] = 1536 + rndi(5120);
  st.eL[i] = 256;
  st.eR[i] = 256;
  st.ks[i] = rndi(2) ? 1 : -1;
  // the hand picks it up to bend it and lays it back on top of the heap, a little off where it was
  st.fx[i] = st.x[i]; st.fy[i] = st.y[i]; st.fa[i] = st.a[i];
  st.tx[i] = st.x[i] + (rndi(9) - 4) * 256;
  st.ty[i] = st.y[i] + (rndi(9) - 4) * 256;
  st.ta[i] = st.a[i] + rndi(3641) - 1820;
  st.mv[i] = 3;
  st.mt[i] = 0;
  st.md[i] = 600000;
  let k = 0;
  for (let j = 0; j < st.nOrd; j++) if (st.ord[j] !== i) st.ord[k++] = st.ord[j];
  st.ord[k] = i;
  st.dirty = 1;
}

// how long a stick's light lasts, ms to fall by e: longer with more sticks so about the same share
// of the heap is lit, and twice as long cold as at the middle of Chill, half as long hot
function lifeMs(st, i) {
  const c = st.chill;
  const e = ((c < 0 ? -c : c) * 355) >> 10;
  const f = c >= 0 ? EXP[e] >> 7 : Math.floor(8388608 / EXP[e]);
  return (((1100 * st.n * st.lf[i]) >> 8) * f) >> 8;
}

function heap(st) {
  let cnt = 0;
  for (let i = 0; i < MAXS; i++) if (st.on[i] && st.mv[i] !== 2) cnt++;
  if (cnt > st.n) {
    let best = -1, bv = -1;
    for (let j = 0; j < st.nOrd; j++) {
      const i = st.ord[j];
      if (st.mv[i] || st.ph[i] !== 2) continue;
      if (st.sp[i] > bv) { bv = st.sp[i]; best = i; }
    }
    if (best < 0) {
      for (let j = 0; j < st.nOrd; j++) {
        const i = st.ord[j];
        if (!st.mv[i] && st.ph[i] === 0) { best = i; break; }
      }
    }
    if (best < 0) {
      for (let j = 0; j < st.nOrd; j++) {
        const i = st.ord[j];
        if (st.mv[i] || st.ph[i] !== 1) continue;
        if (st.prog[i] > bv) { bv = st.prog[i]; best = i; }
      }
    }
    if (best >= 0) pull(st, best);
  } else if (cnt < st.n) {
    toss(st);
  } else {
    let best = -1, bv = -1;
    for (let j = 0; j < st.nOrd; j++) {
      const i = st.ord[j];
      if (st.mv[i] || st.ph[i] !== 2 || st.sp[i] < st.hold[i]) continue;
      if (st.sp[i] > bv) { bv = st.sp[i]; best = i; }
    }
    if (best >= 0) {
      pull(st, best);
      toss(st);
    }
  }
}

function step(st) {
  const sh = st.shake;
  const v = 256 + (((sh + 256) * (sh + 256) * 12) >> 10);   // the light's front, Q8 bins a second
  const vs = (v * 4369) >> 18;                              // and a step
  const mxr = sh > 0 ? (sh * 2) >> 8 : 0;
  for (let i = 0; i < MAXS; i++) {
    if (!st.on[i]) continue;
    if (st.mv[i]) {
      st.mt[i] += STEP_US;
      if (st.mt[i] >= st.md[i]) {
        if (st.mv[i] === 2) { remove(st, i); continue; }
        st.mv[i] = 0;
        st.x[i] = st.tx[i]; st.y[i] = st.ty[i]; st.a[i] = st.ta[i];
      } else {
        const t = Math.floor((st.mt[i] * 256) / st.md[i]);
        let e;
        if (st.mv[i] === 1) {
          const om = 256 - t;
          e = 256 - ((om * om * om) >> 16);
        } else if (st.mv[i] === 3) e = SM[t];
        else e = (t * t) >> 8;
        st.x[i] = st.fx[i] + (((st.tx[i] - st.fx[i]) * e) >> 8);
        st.y[i] = st.fy[i] + (((st.ty[i] - st.fy[i]) * e) >> 8);
        st.a[i] = st.fa[i] + (((st.ta[i] - st.fa[i]) * e) >> 8);
      }
    }
    if (st.ph[i] === 1) {
      if (st.age[i] < 1000000000) st.age[i] += STEP_US;
      const base = 32 + (((sh + 256) * 224) >> 9);
      let fl = base + ((st.el[i] * 96) >> 8), fr = base + ((st.er[i] * 96) >> 8);
      fl = (fl > 256 ? 256 : fl) * 32;
      fr = (fr > 256 ? 256 : fr) * 32;
      if (st.eL[i] < fl) st.eL[i] = Math.min(fl, st.eL[i] + vs);
      if (st.eR[i] < fr) st.eR[i] = Math.min(fr, st.eR[i] + vs);
      st.mx[i] = Math.min(256, st.mx[i] + mxr);
      st.prog[i] += Math.floor(546133 / lifeMs(st, i));
      if (st.prog[i] >= SPENT) { st.ph[i] = 2; st.sp[i] = 0; }
    } else if (st.ph[i] === 2) {
      if (st.sp[i] < 1000000000) st.sp[i] += STEP_US;
    }
    if (st.mv[i] || (st.ph[i] === 1 && st.age[i] < 650000)) st.dirty = 1;
    st.nzo[i] = (st.nzo[i] + st.nzd[i]) & 4095;
  }
  st.nextCrack -= STEP_US;
  if (st.nextCrack <= 0) {
    let cand = 0;
    for (let i = 0; i < MAXS; i++) if (st.on[i] && !st.mv[i] && st.ph[i] === 0) cand++;
    if (cand > 0) {
      let k = rndi(cand);
      for (let i = 0; i < MAXS; i++) {
        if (!(st.on[i] && !st.mv[i] && st.ph[i] === 0)) continue;
        if (k-- === 0) { crack(st, i); break; }
      }
      st.nextCrack = 2500000 + rndi(300) * 10000;
    } else st.nextCrack = 500000;
  }
  st.nextHeap -= STEP_US;
  if (st.nextHeap <= 0) {
    st.nextHeap = 400000;
    heap(st);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let lb = Math.floor(kv[1] + 0.5);
  lb = lb < 0 ? 0 : lb > 4 ? 4 : lb;
  const sk = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const ch = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.curl = Math.floor((cl + 1) * 256) - 256;
  st.shake = Math.floor((sk + 1) * 256) - 256;
  st.chill = Math.floor((ch + 1) * 256) - 256;
  st.n = COUNTS[lb];

  if (!st.ready) {
    for (let k = 0; k < st.n; k++) {
      makeStick(st, k);
      st.ord[st.nOrd++] = k;
    }
    st.nextCrack = 500000;
    st.nextHeap = 400000;
    for (let k = 0; k < PREWARM; k++) step(st);
    st.nextCrack = 1200000;
    st.ready = true;
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// how thin a stick is (0 fat, 256 a bracelet) and how far it curls (256 a closed ring), Q8
function thinOf(st, i) {
  const t = (st.curl + 256) >> 1;
  let th = (((t * 5) >> 2) - 32 - st.u[i]) * 8;
  return th < 0 ? 0 : th > 256 ? 256 : th;
}
function curlOf(st, i, th) {
  const t = (st.curl + 256) >> 1;
  let c = 2 * t - 256 + st.v[i];
  c = c < 0 ? 0 : c > 256 ? 256 : c;
  return (c * th) >> 8;
}

// the bend the hand gives at the crack, Q8 of KMAX
function bendOf(st, i) {
  if (st.ph[i] === 0) return 0;
  if (st.ph[i] === 2) return 38;
  const a = st.age[i];
  if (a < 120000) return Math.floor((a * 256) / 120000);
  if (a < 220000) return 256;
  if (a < 600000) return 256 - Math.floor(((a - 220000) * 218) / 380000);
  return 38;
}

// one step of a stick's centre line: the LEDs within its slab, across the tube and half a step
// along it either way, with a round cap at either end; each LED keeps the nearest step of the stick
function stampSlab(st, i, cx, cy, c, s, end, ro, ro2, hh, sbk, bpl) {
  const ID = st.ID, ID2 = st.ID2, DD = st.DD, DD2 = st.DD2, SB = st.SB, SB2 = st.SB2;
  const ac = c < 0 ? -c : c, as = s < 0 ? -s : s;
  const hx = end !== 0 && ro > hh ? ro : hh;
  const ex = (ac * hx + as * ro) >> 14, ey = (as * hx + ac * ro) >> 14;
  let y0 = (cy - ey + 127) >> 8, y1 = (cy + ey - 128) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  let x0 = (cx - ex + 127) >> 8, x1 = (cx + ex - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 > y1 || x0 > x1) return;
  if (y0 < st.rmin) st.rmin = y0;
  if (y1 > st.rmax) st.rmax = y1;
  const ac256 = c * 256, as256 = s * 256;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - cy, dx0 = x0 * 256 + 128 - cx;
    // along and across the step, Q14 sums stepped one LED at a time
    let sa = dx0 * c + dy * s, se = dy * c - dx0 * s;
    for (let x = x0, p = y * W + x0; x <= x1; x++, p++, sa += ac256, se -= as256) {
      const al = sa >> 14;
      let d2;
      if (end !== 0 && al * end > 0) {
        const pe = se >> 14;
        d2 = pe * pe + al * al;
      } else if (al > hh || al < -hh) continue;
      else {
        const pe = se >> 14;
        d2 = pe * pe;
      }
      if (d2 >= ro2) continue;
      const ds = d2 >> 4;
      if (ID[p] !== i) {
        ID2[p] = ID[p];
        DD2[p] = DD[p];
        SB2[p] = SB[p];
        ID[p] = i;
      } else if (ds >= DD[p]) continue;
      DD[p] = ds;
      const sb = sbk + ((al * bpl) >> 16);
      SB[p] = sb < 0 ? 0 : sb > 8191 ? 8191 : sb;
    }
  }
}

// a stick's shape: fat and straight or thin and curled by Curl, bent at the crack for a moment
// when it is cracked; walked out from its middle both ways in steps of about 2 LED
function stampStick(st, i) {
  const th = thinOf(st, i);
  const T8 = curlOf(st, i, th);
  const r = 640 - ((th * 340) >> 8);
  st.sr2[i] = r * r;
  st.sir[i] = Math.floor(16777216 / (r * r));
  st.si2[i] = Math.floor(65536 / (2 * r));
  const L = 12288 + th * 18 + (st.lv[i] - 128) * 6;
  const n = ((L + 512) >> 10) * 2;
  const half = n >> 1;
  const ds = Math.floor(L / n);
  const dh = Math.floor((T8 * 256) / n);
  const bpl = Math.floor(536870912 / L);
  const km = (KMAX * (288 - T8)) >> 8;
  const kh = (st.ks[i] * ((km * bendOf(st, i)) >> 8)) >> 1;
  const kc = ((st.c[i] * n) >> 13) - half;
  const ro = r + 128, ro2 = ro * ro;
  const hh = (ds >> 1) + 96;
  st.wf[i] = (r * ds) >> 9;
  st.ns[i] = n + 1;
  const a = st.a[i], o = i * MAXK;
  for (let side = 1; side >= -1; side -= 2) {
    let px = st.x[i] << 8, py = st.y[i] << 8;
    for (let m = side > 0 ? 0 : 1; m <= half; m++) {
      const k = m * side;
      const d = k - kc;
      const h = a + dh * k + (d <= -2 ? -kh : d >= 2 ? kh : (kh * d) >> 1);
      const c = cosA(h), s = sinA(h);
      if (m > 0) {
        px += side * ((c * ds) >> 6);
        py += side * ((s * ds) >> 6);
      }
      const cx = px >> 8, cy = py >> 8;
      const sbk = Math.floor(((k + half) * 8192) / n);
      stampSlab(st, i, cx, cy, c, s, m === half ? side : 0, ro, ro2, hh, sbk, bpl);
      st.spx[o + k + half] = cx;
      st.spy[o + k + half] = cy;
      st.spb[o + k + half] = sbk;
    }
  }
}

// a stick's light onto the floor's grid, step by step, each shared bilinearly among the four
// nearest cells
function splatStick(st, i) {
  if (!st.lit[i]) return;
  const HR = st.HR, HG = st.HG, HB = st.HB;
  const o = i * MAXK, cb = i * (NC + 1), wf = st.wf[i];
  for (let k = 0; k < st.ns[i]; k++) {
    const b = cb + ((st.spb[o + k] + 64) >> 7);
    const r = (st.CR[b] * wf) >> 8, g = (st.CG[b] * wf) >> 8, bl = (st.CB[b] * wf) >> 8;
    const gx = (st.spx[o + k] - 512) >> 2, gy = (st.spy[o + k] - 512) >> 2;
    const c0 = gx >> 8, r0 = gy >> 8, wx = gx & 255, wy = gy & 255;
    for (let q = 0; q < 4; q++) {
      const cc = c0 + (q & 1), rr = r0 + (q >> 1);
      if (cc < 0 || cc >= HW || rr < 0 || rr >= HH) continue;
      const w = (((q & 1) ? wx : 256 - wx) * ((q >> 1) ? wy : 256 - wy)) >> 8;
      const oo = rr * HW + cc;
      HR[oo] += (r * w) >> 8;
      HG[oo] += (g * w) >> 8;
      HB[oo] += (bl * w) >> 8;
    }
  }
}

// the light along a stick, bin by bin: where the activator has reached, the streaks where it has
// not mixed, how far the stick has faded, and the white flash at the crack
function glowStick(st, i, peak, ag) {
  const base = i * (NC + 1);
  const ph = st.ph[i];
  let g0 = 0;
  if (ph === 1) {
    let idx = st.prog[i] >> 8;
    if (idx > 1023) idx = 1023;
    const age = st.age[i];
    const rise = age >= 700000 ? 256 : Math.floor(age / 2734);
    g0 = ((((EXP[idx] >> 7) * rise) >> 8) * peak) >> 8;
  } else if (ph === 2) {
    g0 = 20 - (st.sp[i] >> 18);
    if (g0 < 0) g0 = 0;
  }
  let fa = 0;
  if (ph === 1 && st.age[i] < FLASH_US) {
    const q = 256 - Math.floor((st.age[i] * 256) / FLASH_US);
    fa = (((q * q) >> 8) * 420) >> 8;
  }
  st.lit[i] = g0 > 0 || fa > 0 ? 1 : 0;
  if (!st.lit[i]) return;
  const A = (ag * (256 - st.mx[i])) >> 8;
  const c = st.c[i], nzo = st.nzo[i], nb = i * 16;
  const dy = DYE[st.col[i]];
  // where each front will stop, as step() works it out; a front still on its way carries a bright
  // head, which fades over the last bin before it stops
  let hL = 0, hR = 0;
  if (ph === 1) {
    const base = 32 + (((st.shake + 256) * 224) >> 9);
    let fl = base + ((st.el[i] * 96) >> 8), fr = base + ((st.er[i] * 96) >> 8);
    fl = (fl > 256 ? 256 : fl) * 32 - st.eL[i];
    fr = (fr > 256 ? 256 : fr) * 32 - st.eR[i];
    hL = fl < 0 ? 0 : fl > 256 ? 256 : fl;
    hR = fr < 0 ? 0 : fr > 256 ? 256 : fr;
  }
  for (let b = 0; b <= NC; b++) {
    const pos = b * 128;
    const dist = pos >= c ? pos - c : c - pos;
    const ext = pos >= c ? st.eR[i] : st.eL[i];
    const hk = pos >= c ? hR : hL;
    const p = (b * 64 + nzo) & 4095;
    const k = p >> 8, f = p & 255;
    const n0 = st.nz[nb + k], n1 = st.nz[nb + ((k + 1) & 15)];
    const nzv = n0 + (((n1 - n0) * SM[f]) >> 8);
    let fr = ext - dist + (((nzv - 128) * A) >> 8);
    fr = fr < 0 ? 0 : fr > 384 ? 256 : (fr * 171) >> 8;
    const sv = 256 - ((A * nzv) >> 8);
    let g = (((g0 * fr) >> 8) * sv) >> 8;
    if (hk > 0) {
      const t = 384 - Math.abs(ext - dist - 256);
      if (t > 0) g += (((g0 * ((t * 171) >> 8)) >> 8) * hk) >> 8;
    }
    const wd = 896 - dist;
    const w = (wd > 0 ? (fa * wd) / 896 | 0 : 0) + (g > 220 ? g - 220 : 0);
    st.CR[base + b] = ((dy[0] * g) >> 8) + w;
    st.CG[base + b] = ((dy[1] * g) >> 8) + w;
    st.CB[base + b] = ((dy[2] * g) >> 8) + w;
  }
}

// a stick that will stamp the same next frame: not moving and not still being bent
function still(st, i) {
  return !st.mv[i] && !(st.ph[i] === 1 && st.age[i] < 650000);
}

function copyRows(src, dst, y0, y1) {
  if (y0 > y1) return;
  const a = y0 * W, b = (y1 + 1) * W;
  dst.ID.set(src.ID.subarray(a, b), a);
  dst.ID2.set(src.ID2.subarray(a, b), a);
  dst.DD.set(src.DD.subarray(a, b), a);
  dst.DD2.set(src.DD2.subarray(a, b), a);
  dst.SB.set(src.SB.subarray(a, b), a);
  dst.SB2.set(src.SB2.subarray(a, b), a);
}

// the heap stamped in order, bottom first: the still sticks at the bottom come from the base,
// which grows as sticks settle and is stamped afresh when one inside it is picked up or Curl
// moves; returns the rows whose stamping may have changed, packed as y0 * 256 + y1
function restamp(st) {
  const ord = st.ord, n = st.nOrd;
  const work = { ID: st.ID, ID2: st.ID2, DD: st.DD, DD2: st.DD2, SB: st.SB, SB2: st.SB2 };
  const base = { ID: st.bID, ID2: st.bID2, DD: st.bDD, DD2: st.bDD2, SB: st.bSB, SB2: st.bSB2 };
  let keep = 0;
  if (st.curl === st.baseCurl) {
    while (keep < st.baseN && keep < n && ord[keep] === st.bOrd[keep] && still(st, ord[keep])) keep++;
  }
  let lo = 0;
  while (lo < n && still(st, ord[lo])) lo++;
  let f0, f1;
  const full = keep < st.baseN || st.curl !== st.baseCurl;
  if (full) {
    st.ID.fill(-1);
    st.ID2.fill(-1);
    st.baseN = 0;
    st.baseCurl = st.curl;
    f0 = 0;
    f1 = H - 1;
  } else {
    copyRows(base, work, st.smin, st.smax);
    f0 = st.smin;
    f1 = st.smax;
  }
  st.rmin = H;
  st.rmax = -1;
  for (let j = st.baseN; j < lo; j++) {
    stampStick(st, ord[j]);
    st.bOrd[j] = ord[j];
  }
  if (full) copyRows(work, base, 0, H - 1);
  else if (lo > st.baseN) copyRows(work, base, st.rmin, st.rmax);
  if (lo > st.baseN) st.baseN = lo;
  if (st.rmin < f0) f0 = st.rmin;
  if (st.rmax > f1) f1 = st.rmax;
  st.rmin = H;
  st.rmax = -1;
  for (let j = lo; j < n; j++) stampStick(st, ord[j]);
  st.smin = st.rmin;
  st.smax = st.rmax;
  if (st.rmin < f0) f0 = st.rmin;
  if (st.rmax > f1) f1 = st.rmax;
  return f0 > f1 ? -1 : f0 * 256 + f1;
}

// box sums along a row and down a column, the edges counted as dark; split at rb and the far
// end less rb so the inner loop has no tests (rb is 1 to 4)
function boxH(src, dst, rb) {
  const rc = RCP[2 * rb + 1];
  for (let y = 0; y < HH; y++) {
    const o = y * HW;
    let s = 0, x = 0;
    for (; x < rb; x++) s += src[o + x];
    for (x = 0; x < rb; x++) {
      s += src[o + x + rb];
      dst[o + x] = (s * rc) >> 16;
    }
    for (; x < HW - rb; x++) {
      s += src[o + x + rb];
      dst[o + x] = (s * rc) >> 16;
      s -= src[o + x - rb];
    }
    for (; x < HW; x++) {
      dst[o + x] = (s * rc) >> 16;
      s -= src[o + x - rb];
    }
  }
}
function boxV(src, dst, rb) {
  const rc = RCP[2 * rb + 1], up = rb * HW;
  for (let x = 0; x < HW; x++) {
    let s = 0, y = 0, q = x;
    for (; y < rb; y++) s += src[y * HW + x];
    for (y = 0; y < rb; y++, q += HW) {
      s += src[q + up];
      dst[q] = (s * rc) >> 16;
    }
    for (; y < HH - rb; y++, q += HW) {
      s += src[q + up];
      dst[q] = (s * rc) >> 16;
      s -= src[q - up];
    }
    for (; y < HH; y++, q += HW) {
      dst[q] = (s * rc) >> 16;
      s -= src[q - up];
    }
  }
}
function blur(g, t, rb) {
  for (let k = 0; k < 2; k++) {
    boxH(g, t, rb);
    boxV(t, g, rb);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const ch = st.chill;
  const peak = 170 + (((ch + 256) * 85) >> 8);
  const rb = 1 + (((ch + 256) * 3 + 128) >> 9);
  const fg = 110 + (((ch + 256) * 60) >> 9);
  const af = Math.floor(35840 / fg);
  const ag = ((256 - st.shake) * 110) >> 8;
  const ID = st.ID, ID2 = st.ID2, DD = st.DD, DD2 = st.DD2, SB = st.SB, SB2 = st.SB2;
  const CR = st.CR, CG = st.CG, CB = st.CB, LIT = st.lit, SR2 = st.sr2, SIR = st.sir, SI2 = st.si2;
  const HR = st.HR, HG = st.HG, HB = st.HB, LR = st.LR, LG = st.LG, LB = st.LB;
  const XR = st.XR, XG = st.XG, XB = st.XB;

  for (let j = 0; j < st.nOrd; j++) glowStick(st, st.ord[j], peak, ag);
  if (st.dirty || st.curl !== st.lastCurl) {
    const rows = restamp(st);
    st.dirty = 0;
    st.lastCurl = st.curl;
    const pe = rows < 0 ? 0 : ((rows & 255) + 1) * W;
    for (let p = rows < 0 ? 0 : (rows >> 8) * W; p < pe; p++) {
      const i = ID[p];
      if (i < 0) continue;
      let a = 128 + (((SR2[i] - DD[p] * 16) * SI2[i]) >> 8);
      st.AT[p] = a < 0 ? 0 : a > 255 ? 255 : a;
      let q = (DD[p] * SIR[i]) >> 12;
      st.PM[p] = PMQ[q > 256 ? 256 : q];
      st.BI[p] = i * (NC + 1) + ((SB[p] + 64) >> 7);
      const j = ID2[p];
      if (j < 0) continue;
      a = 128 + (((SR2[j] - DD2[p] * 16) * SI2[j]) >> 8);
      st.AU[p] = a < 0 ? 0 : a > 255 ? 255 : a;
      q = (DD2[p] * SIR[j]) >> 12;
      st.PU[p] = PMQ[q > 256 ? 256 : q];
      st.BU[p] = j * (NC + 1) + ((SB2[p] + 64) >> 7);
    }
  }
  const AT = st.AT, AU = st.AU, PM = st.PM, PU = st.PU, BI = st.BI, BU = st.BU;
  HR.fill(0);
  HG.fill(0);
  HB.fill(0);
  for (let j = 0; j < st.nOrd; j++) splatStick(st, st.ord[j]);
  blur(HR, st.HT, rb);
  blur(HG, st.HT, rb);
  blur(HB, st.HT, rb);
  // the floor's light falls off faster than the blur alone: faint spill far from a stick goes dark
  for (let k = 0; k < HW * HH; k++) {
    const r = HR[k] > 40000 ? 40000 : HR[k], g = HG[k] > 40000 ? 40000 : HG[k], b = HB[k] > 40000 ? 40000 : HB[k];
    HR[k] = r - 20 + (r <= 380 ? KN[r] : 0);
    HG[k] = g - 20 + (g <= 380 ? KN[g] : 0);
    HB[k] = b - 20 + (b <= 380 ? KN[b] : 0);
  }

  for (let y = 0, p = 0; y < H; y++) {
    const pos = y * 64 - 96;
    let r0 = pos >> 8, r1 = r0 + 1;
    const wy = pos & 255;
    r0 = (r0 < 0 ? 0 : r0 > HH - 1 ? HH - 1 : r0) * HW;
    r1 = (r1 < 0 ? 0 : r1 > HH - 1 ? HH - 1 : r1) * HW;
    // this row's light on the floor, already scaled by how much the floor gives back
    for (let c = 0; c < HW; c++) {
      LR[c] = ((HR[r0 + c] + (((HR[r1 + c] - HR[r0 + c]) * wy) >> 8)) * fg) >> 8;
      LG[c] = ((HG[r0 + c] + (((HG[r1 + c] - HG[r0 + c]) * wy) >> 8)) * fg) >> 8;
      LB[c] = ((HB[r0 + c] + (((HB[r1 + c] - HB[r0 + c]) * wy) >> 8)) * fg) >> 8;
    }
    // and across the row, LED by LED: two LEDs on the first and last cell, four between each two
    XR[0] = XR[1] = LR[0];
    XG[0] = XG[1] = LG[0];
    XB[0] = XB[1] = LB[0];
    XR[62] = XR[63] = LR[HW - 1];
    XG[62] = XG[63] = LG[HW - 1];
    XB[62] = XB[63] = LB[HW - 1];
    for (let c = 0; c < HW - 1; c++) {
      const dr = LR[c + 1] - LR[c], dg = LG[c + 1] - LG[c], db = LB[c + 1] - LB[c];
      let vr = LR[c] * 256 + dr * 32, vg = LG[c] * 256 + dg * 32, vb = LB[c] * 256 + db * 32;
      for (let t = 4 * c + 2; t < 4 * c + 6; t++) {
        XR[t] = vr >> 8;
        XG[t] = vg >> 8;
        XB[t] = vb >> 8;
        vr += dr * 64;
        vg += dg * 64;
        vb += db * 64;
      }
    }
    for (let x = 0; x < W; x++, p++) {
      const hr = XR[x], hg = XG[x], hb = XB[x];
      let fr = 2 + hr, fgg = 2 + hg, fb = 3 + hb;
      fr = fr > 255 ? 255 : fr;
      fgg = fgg > 255 ? 255 : fgg;
      fb = fb > 255 ? 255 : fb;
      const i = ID[p];
      if (i >= 0) {
        // the light that falls on the tubes from the sticks around them, tinted by their own dye
        const ar = (hr * af) >> 8, ag2 = (hg * af) >> 8, ab = (hb * af) >> 8;
        const lum = (ar + 2 * ag2 + ab) >> 2;
        const at = AT[p];
        // the stick underneath: over the floor where the top one does not cover the LED, and its
        // light through the top one, which lets about half of it through
        let ur = 0, ug = 0, ub = 0;
        const j = ID2[p];
        if (j >= 0 && (at < 255 || LIT[j])) {
          const au = AU[p];
          let er = 0, eg = 0, eb = 0;
          if (LIT[j]) {
            const pm = PU[p], b = BU[p];
            er = (CR[b] * pm) >> 8;
            eg = (CG[b] * pm) >> 8;
            eb = (CB[b] * pm) >> 8;
            er = er > 255 ? 255 : er;
            eg = eg > 255 ? 255 : eg;
            eb = eb > 255 ? 255 : eb;
          }
          if (at < 255) {
            const dj = DYE[st.col[j]];
            const rim = (lum * (256 - PU[p])) >> 8;
            let tr = er + (ar >> 1) + ((dj[0] * lum) >> 10) + rim;
            let tg = eg + (ag2 >> 1) + ((dj[1] * lum) >> 10) + rim;
            let tb = eb + (ab >> 1) + ((dj[2] * lum) >> 10) + rim;
            tr = tr > 255 ? 255 : tr;
            tg = tg > 255 ? 255 : tg;
            tb = tb > 255 ? 255 : tb;
            fr += ((tr - fr) * au) >> 8;
            fgg += ((tg - fgg) * au) >> 8;
            fb += ((tb - fb) * au) >> 8;
          }
          ur = (er * au) >> 8;
          ug = (eg * au) >> 8;
          ub = (eb * au) >> 8;
        }
        let er = 0, eg = 0, eb = 0;
        if (LIT[i]) {
          const pm = PM[p], b = BI[p];
          er = (CR[b] * pm) >> 8;
          eg = (CG[b] * pm) >> 8;
          eb = (CB[b] * pm) >> 8;
        }
        // clear plastic: most of the light around passes through, a little lights the dye, and
        // the tube's curved sides catch it as a pale rim
        const dy = DYE[st.col[i]];
        const rim = (lum * (256 - PM[p])) >> 8;
        let tr = er + (ar >> 1) + ((dy[0] * lum) >> 10) + rim + ((ur * 140) >> 8);
        let tg = eg + (ag2 >> 1) + ((dy[1] * lum) >> 10) + rim + ((ug * 140) >> 8);
        let tb = eb + (ab >> 1) + ((dy[2] * lum) >> 10) + rim + ((ub * 140) >> 8);
        tr = tr > 253 ? 255 : tr + 2;
        tg = tg > 253 ? 255 : tg + 2;
        tb = tb > 252 ? 255 : tb + 3;
        if (at === 255) {
          fr = tr;
          fgg = tg;
          fb = tb;
        } else {
          fr += ((tr - fr) * at) >> 8;
          fgg += ((tg - fgg) * at) >> 8;
          fb += ((tb - fb) * at) >> 8;
        }
      }
      display.setPixel(x, y, fr, fgg, fb);
    }
  }
}
