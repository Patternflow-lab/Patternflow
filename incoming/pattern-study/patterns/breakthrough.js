// ===== Patternflow pattern =====
// Title:   Breakthrough
// Family:  resistance
// Idea:    Bacteria spread up a plate whose agar holds a stronger dose of antibiotic in every band, the front stops dead at each band's edge and piles up there until one cell mutates past it, and that mutant's lineage fans out into the new band in a colour of its own, so the plate grows a tree of fans.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the MEGA-plate (Microbial Evolution and Growth Arena) of Michael Baym, Tami Lieberman, Roy Kishony and colleagues (Science, 2016), a plate 60 by 120 cm whose bands of agar each held about ten times more antibiotic than the last, where E. coli crossed them in about eleven days, from memory; original code, pattern round 575
// Round:   575
// ===============================
// @matrix 64x128
// @knobs Dose=-1..1, Bands=0..4, Mutate=-1..1, Swim=-1..1
//
// Knob 1: Dose. How hard each band bites. At -1 the bands only slow the colony down: a lineage creeps on across one or two bands it is not resistant to, and mutants rise out of the creeping edge, so the front never stops and the plate fills with ragged sectors. From the middle, the opening, a band stops every cell that is not resistant enough and the front waits about 5 s at each edge. Above the middle the drug also taxes a lineage that only just covers its band: at 1 it grows there at about two fifths of the plain speed, so fresh fans open slowly and a jackpot more resistant than it needs runs past them.
// Knob 2: Bands. How tall a band is: 64 LED at 0, 44 at 1, 32 at 2 (the opening), 25 at 3 and 20 at 4, so the panel holds from two to six of them.
// Knob 3: Mutate. How often a held cell's offspring gain resistance. At -1 an edge holds about 9 s and one or two fans get across it; at 1 it breaks in about 3 s, in several places at once, and the band fills with narrow fans.
// Knob 4: Swim. How freely the cells move through the agar. At -1 the front is slow and ragged and pushes forward in fingers where the agar is soft; at 1 it is fast and smooth and each fan opens as a round half disc.
//
// The plate. The panel is a stretch of black agar 64 LED wide, and the plate goes on upward
// without end. The bottom is plain agar and every band above it holds more drug. A colony
// takes an empty LED when the pressure from its neighbours, four of them weighed 5 and the
// four corners 3, adds up past that LED's threshold, which smooth noise in the agar sets
// between a sixteenth and twice the plain value as Swim roughens it. A neighbour pushes
// fully when its resistance covers the band, partly when Dose leaves the band leaky or taxes
// a lineage that only just covers it, and not at all otherwise. Of the neighbours pushing hardest, one drawn by weight takes the LED,
// so the boundary between two lineages growing side by side wanders as it does in a real
// colony. Where a lineage is held back, every tick each LED it touches across the edge may
// grow a mutant one level more resistant, a chance that grows with the square of how long
// the parent cell has sat there, because cells pile up while they wait; so an edge holds,
// then breaks in a few places close together. One mutant in about twenty-three is a jackpot
// two or three levels up that crosses the next band or two without stopping. Colonisations
// are collected over a tick and applied after, so the front grows the same in every direction.
//
// Colour. Each lineage has a hue of its own: a mutant's lies 37 to 98 degrees either way from
// its parent's, folded back inside the arc from jade through azure and violet to rose, so
// sister fans read apart and no lineage takes the yellows that go brown when dim. A colony is
// near white where it has just grown, settles into its colour within two seconds, then dims
// over about a minute, brighter where it grew at the start of each 2 s pulse, so a
// fan keeps rings of the fronts it had. Cells held under a band's edge pile up three rows
// deep and glow brighter the longer they wait, with a slow shimmer. The band edges show as
// thin cool lines across the empty agar ahead.
//
// The view follows the highest colony so that it sits about a quarter of the way down,
// easing up only, and the plate below scrolls away. The plate runs 75 s before the first
// frame, with the knobs it opens with.
//
// The device twin, breakthrough.h, draws the same frames: every number is an integer, every
// random draw comes from one xorshift seeded by two 32-bit draws, and nothing in the frame
// loop calls libm.

const W = 64;
const H = 128;
const RW = 256;              // rows of plate kept, a ring
const TICK_US = 33333;       // the plate is stepped at 30 Hz
const PREWARM = 2250;        // 75 s of ticks before the first frame
const BANDH = [64, 44, 32, 25, 20];
const QMAX = 2048;
// lineage hues, of 1536, stay between jade (131 degrees) and rose (347), folded back at
// either end, so no lineage takes the yellows and oranges that go brown when dim
const HUE_LO = 560;
const HUE_HI = 1480;
const THB = 22000;           // the plain colonisation threshold
const VIEW_FRONT = 34;       // the highest colony sits this far down the panel

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// 2^(i/256), Q16, by repeated multiplication so both languages build the same table
const P2 = new Int32Array(256);
P2[0] = 65536;
for (let i = 1; i < 256; i++) P2[i] = Math.floor((P2[i - 1] * 65714) / 65536);
const pow2q = (e) => {
  const n = e >> 8;
  const v = P2[e & 255];
  return n >= 0 ? v << n : v >> -n;
};
// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// smoothstep over eight steps, Q8
const SS8 = new Int32Array(9);
for (let i = 0; i <= 8; i++) SS8[i] = Math.floor((i * i * (24 - 2 * i) * 256) / 512);
const RCP = new Int32Array(256);
for (let n = 1; n < 256; n++) RCP[n] = Math.floor(65536 / n);
// a colony's look by age (an age step is 8 ticks): white when new, then its colour, dimming
const WB = new Int32Array(256);
const BRT = new Int32Array(256);
{
  const w0 = [210, 140, 86, 48, 22, 8];
  for (let a = 0; a < 256; a++) {
    WB[a] = a < 6 ? w0[a] : 0;
    BRT[a] = a <= 4 ? 240 : a <= 60 ? 240 - Math.floor(((a - 4) * 100) / 56) : 140 - Math.floor(((a - 60) * 44) / 195);
  }
}

// growth zones: a colony is brighter where it grew at the start of each 2 s pulse,
// so a fan keeps the outline of every front it had, like the rings of a colony on a dish
const ZN = new Int32Array(16);
for (let z = 0; z < 16; z++) ZN[z] = 256 - Math.floor((z * z * 96) / 225);
// an LED's fixed shade once taken: its grain times the zone it grew in
const shade = (x, wy, T) => ((216 + (hash8(x, wy) >> 3)) * ZN[(T >> 2) & 15]) >> 8;

function hash8(a, b) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h >>> 24;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}

// hue of 1536, saturation and value of 255, to the lineage's colour
function paint(s, id) {
  let h = s.HUE[id] % 1536;
  if (h < 0) h += 1536;
  const sat = s.SAT[id], v = s.VAL[id];
  const sec = h >> 8, f = h & 255;
  const p = (v * (256 - sat)) >> 8;
  const q = (v * (256 - ((sat * f) >> 8))) >> 8;
  const t = (v * (256 - ((sat * (256 - f)) >> 8))) >> 8;
  let r, g, b;
  if (sec === 0) { r = v; g = t; b = p; }
  else if (sec === 1) { r = q; g = v; b = p; }
  else if (sec === 2) { r = p; g = v; b = t; }
  else if (sec === 3) { r = p; g = q; b = v; }
  else if (sec === 4) { r = t; g = p; b = v; }
  else { r = v; g = p; b = q; }
  s.LR[id] = r;
  s.LG[id] = g;
  s.LB[id] = b;
}

function newState() {
  return {
    ready: false, rs: 1, acc: 0, T: 0,
    OWN: new Uint8Array(W * RW), AGE: new Uint8Array(W * RW), NZ: new Uint8Array(W * RW), BT: new Uint8Array(W * RW),
    CAND: new Uint8Array(W * RW), PR: new Uint16Array(W * RW), EMP: new Int32Array(RW),
    RES: new Int32Array(256), HUE: new Int32Array(256),
    SAT: new Int32Array(256), VAL: new Int32Array(256), CNT: new Int32Array(256),
    LR: new Int32Array(256), LG: new Int32Array(256), LB: new Int32Array(256),
    QI: new Int32Array(QMAX), QY: new Int32Array(QMAX), QL: new Int32Array(QMAX), QM: new Int32Array(QMAX),
    next: 1, VT: 0, LT: 0, FR: 0,
    bh: 32, c0: 256, leak1: 0, leak2: 0, pm: 0, spd: 256, jit: 100, dz: 256,
    rowA: new Int32Array(W * 3), rowB: new Int32Array(W * 3),
  };
}

const band = (s, wy) => (wy >= 0 ? 0 : 1 + Math.floor((-1 - wy) / s.bh));

// the agar's softness at a spot: noise on an 8 LED lattice and a little per LED
function soft(x, wy) {
  const cx = x >> 3, cy = wy >> 3, fx = SS8[x & 7], fy = SS8[wy & 7];
  const a = hash8(cx, cy), b = hash8(cx + 1, cy), c = hash8(cx, cy + 1), d = hash8(cx + 1, cy + 1);
  const top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
  let n = (top * 256 + (bot - top) * fy) >> 16;
  n += (hash8(x + 977, wy) - 128) >> 2;
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

// a fresh row of plate at wy, in the ring slot of the row that falls off the bottom
function newRow(s, wy) {
  const r0 = (wy & 255) * W;
  for (let x = 0; x < W; x++) {
    const i = r0 + x;
    const o = s.OWN[i];
    if (o) s.CNT[o]--;
    s.OWN[i] = 0;
    s.AGE[i] = 0;
    s.BT[i] = 0;
    s.PR[i] = 0;
    s.CAND[i] = 0;
    s.NZ[i] = soft(x, wy);
  }
  s.EMP[wy & 255] = W;
}

function newLin(s, parent, dres) {
  let id = 0;
  for (let n = 0; n < 255; n++) {
    const c = 1 + ((s.next + n) % 255);
    if (s.CNT[c] === 0) { id = c; break; }
  }
  if (!id) return parent;
  s.next = id;
  s.RES[id] = s.RES[parent] + dres;
  // a mutant's hue jumps 37 to 98 degrees from its parent's, either way
  const a = rnd(s);
  const mag = 160 + (((a >>> 24) * 260) >> 8);
  let h = s.HUE[parent] + (a & 0x10000 ? -mag : mag);
  if (h < HUE_LO) h = 2 * HUE_LO - h;
  if (h > HUE_HI) h = 2 * HUE_HI - h;
  s.HUE[id] = h;
  const b = rnd(s);
  s.SAT[id] = 150 + (((b >>> 24) * 80) >> 8);
  s.VAL[id] = 222 + ((b >>> 16) & 31);
  paint(s, id);
  return id;
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  if (s.rs === 0) s.rs = 1;
  s.VT = -100 << 8;
  s.LT = (s.VT >> 8) - 96;
  for (let wy = s.LT; wy < s.LT + RW; wy++) newRow(s, wy);
  // four founders across the bottom of the plate, each a colour near azure
  const fid = [0, 0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const id = f + 1;
    s.RES[id] = 0;
    s.HUE[id] = 760 + (((rnd(s) >>> 24) * 160) >> 8);
    s.SAT[id] = 140 + ((rnd(s) >>> 24) & 31);
    s.VAL[id] = 232;
    paint(s, id);
    fid[f] = id;
  }
  s.next = 5;
  const cut = 10 + rndi(s, 44);
  for (let wy = 0; wy < 6; wy++) {
    const r0 = (wy & 255) * W;
    for (let x = 0; x < W; x++) {
      const f = ((x + cut) * 4 >> 6) & 3;
      const i = r0 + x;
      s.OWN[i] = fid[f];
      s.AGE[i] = 255;
      s.BT[i] = shade(x, wy, 0);
      s.CNT[fid[f]]++;
      s.EMP[wy & 255]--;
    }
  }
  s.FR = 0;
}

const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// the neighbour of empty LED i that takes it: of those pushing hardest, one drawn by weight
// with a hash of the LED and the tick, so the boundary between two lineages that grow side by
// side wanders the way the sector boundaries of a real colony do
function pick(s, i, x, r0, rm, rp, k, bcap) {
  const OWN = s.OWN, RES = s.RES;
  let tw = 0, r = -1, L = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let n = 0; n < 8; n++) {
      let j, w;
      if (n === 0) { j = rp + x; w = 5; }
      else if (n === 1) { if (x === 0) continue; j = r0 + x - 1; w = 5; }
      else if (n === 2) { if (x === W - 1) continue; j = r0 + x + 1; w = 5; }
      else if (n === 3) { j = rm + x; w = 5; }
      else if (n === 4) { if (x === 0) continue; j = rp + x - 1; w = 3; }
      else if (n === 5) { if (x === W - 1) continue; j = rp + x + 1; w = 3; }
      else if (n === 6) { if (x === 0) continue; j = rm + x - 1; w = 3; }
      else { if (x === W - 1) continue; j = rm + x + 1; w = 3; }
      const N = OWN[j];
      if (!N) continue;
      const d = k - RES[N];
      const cap = d < 0 || k === 0 ? 256 : d === 0 ? s.c0 : d === 1 ? s.leak1 : d === 2 ? s.leak2 : 0;
      if (cap !== bcap) continue;
      if (pass === 0) tw += w;
      else {
        r -= w;
        if (r < 0) return N;
      }
      L = N;
    }
    r = (hash8(i, s.T) * tw) >> 8;
  }
  return L;
}

function step(s) {
  s.T++;
  const OWN = s.OWN, AGE = s.AGE, PR = s.PR, NZ = s.NZ, CAND = s.CAND, RES = s.RES;
  // age one row in eight each tick
  for (let r = s.T & 7; r < RW; r += 8) {
    const r0 = r * W;
    for (let x = 0; x < W; x++) {
      const i = r0 + x;
      if (OWN[i] && AGE[i] < 255) AGE[i]++;
    }
  }
  const vt = s.VT >> 8;
  let ys = s.FR - 1;
  if (ys < s.LT + 1) ys = s.LT + 1;
  let ye = vt + H + 8;
  if (ye > s.LT + RW - 2) ye = s.LT + RW - 2;
  const c0 = s.c0, leak1 = s.leak1, leak2 = s.leak2, spd = s.spd, jit = s.jit, pm = s.pm;
  let nq = 0;
  for (let wy = ys; wy <= ye; wy++) {
    const r = wy & 255;
    if (s.EMP[r] === 0) continue;
    const k = band(s, wy);
    const r0 = r * W, rm = ((wy - 1) & 255) * W, rp = ((wy + 1) & 255) * W;
    for (let x = 0; x < W; x++) {
      const i = r0 + x;
      if (OWN[i]) continue;
      let acc = 0, best = 0, bcap = 0, bres = -1, par = 0, pa = 0;
      for (let n = 0; n < 8; n++) {
        let j, w;
        if (n === 0) { j = rp + x; w = 5; }
        else if (n === 1) { if (x === 0) continue; j = r0 + x - 1; w = 5; }
        else if (n === 2) { if (x === W - 1) continue; j = r0 + x + 1; w = 5; }
        else if (n === 3) { j = rm + x; w = 5; }
        else if (n === 4) { if (x === 0) continue; j = rp + x - 1; w = 3; }
        else if (n === 5) { if (x === W - 1) continue; j = rp + x + 1; w = 3; }
        else if (n === 6) { if (x === 0) continue; j = rm + x - 1; w = 3; }
        else { if (x === W - 1) continue; j = rm + x + 1; w = 3; }
        const L = OWN[j];
        if (!L) continue;
        const d = k - RES[L];
        const cap = d < 0 || k === 0 ? 256 : d === 0 ? c0 : d === 1 ? leak1 : d === 2 ? leak2 : 0;
        if (cap) {
          acc += w * cap;
          if (cap > bcap || (cap === bcap && RES[L] > bres)) { bcap = cap; best = L; bres = RES[L]; }
        }
        if (d >= 1 && !par) {
          par = L;
          pa = AGE[j];
        }
      }
      if (par && nq < QMAX) {
        // the longer the parent has sat at the edge, the more cells have piled up there to
        // mutate: the chance grows with the square of its age, up to 48 age steps
        const aa = pa < 48 ? pa * pa : 2304;
        if (rnd(s) < (((pm >> 4) * aa) >> 4)) {
          s.QI[nq] = i; s.QY[nq] = wy; s.QL[nq] = par; s.QM[nq] = 1; nq++;
          continue;
        }
      }
      if (acc) {
        let p = PR[i] + ((acc * spd) >> 8);
        const th = (THB * (256 + (((NZ[i] - 128) * jit) >> 7))) >> 8;
        if (p >= th && nq < QMAX) {
          s.QI[nq] = i; s.QY[nq] = wy; s.QL[nq] = pick(s, i, x, r0, rm, rp, k, bcap); s.QM[nq] = 0; nq++;
        } else {
          PR[i] = p > 65535 ? 65535 : p;
          CAND[i] = best;
        }
      }
    }
  }
  for (let q = 0; q < nq; q++) {
    const i = s.QI[q], wy = s.QY[q];
    let L = s.QL[q];
    if (s.QM[q]) {
      const j = rnd(s) >>> 24;
      L = newLin(s, L, j < 4 ? 3 : j < 11 ? 2 : 1);
    }
    OWN[i] = L;
    AGE[i] = 0;
    s.BT[i] = shade(i & 63, wy, s.T);
    PR[i] = 0;
    s.CNT[L]++;
    s.EMP[wy & 255]--;
    if (wy < s.FR) s.FR = wy;
  }
  // the view eases up to keep the highest colony near the top, and the plate below drops off
  const tgt = (s.FR - VIEW_FRONT) << 8;
  if (tgt < s.VT) {
    const diff = s.VT - tgt;
    let st = diff >> 4;
    st = st < 24 ? 24 : st > 160 ? 160 : st;
    s.VT -= st < diff ? st : diff;
  }
  const lt = (s.VT >> 8) - 96;
  while (s.LT > lt) {
    s.LT--;
    newRow(s, s.LT);
  }
}

function knob256(v, lo, hi) {
  const q = Math.floor(v * 256);
  return q < lo ? lo : q > hi ? hi : q;
}

function setKnobs(s, kv) {
  const dz = knob256(kv[0], -256, 256) + 256;
  let nb = (knob256(kv[1], 0, 1024) + 128) >> 8;
  if (nb > 4) nb = 4;
  const mz = knob256(kv[2], -256, 256) + 256;
  const sz = knob256(kv[3], -256, 256) + 256;
  s.dz = dz;
  s.bh = BANDH[nb];
  // above the middle the drug taxes a lineage that only just covers its band: it grows at
  // down to 106/256 of the plain speed there, while one more resistant than it needs does not
  s.c0 = dz > 256 ? 256 - (((dz - 256) * 150) >> 8) : 256;
  s.leak1 = dz < 256 ? ((256 - dz) * 170) >> 8 : 0;
  s.leak2 = dz < 128 ? ((128 - dz) * 140) >> 7 : 0;
  s.pm = (pow2q(((mz - 256) * 5) >> 1) * 3282) >> 8;
  s.spd = 110 + ((sz * 300) >> 9);
  s.jit = 40 + (((512 - sz) * 200) >> 9);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(s, kv);
  if (!s.ready) {
    first(s);
    for (let t = 0; t < PREWARM; t++) step(s);
    s.ready = true;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK_US) {
    s.acc -= TICK_US;
    step(s);
  }
}

// the colours of one row of plate, into out
function rowColours(s, wy, out) {
  const OWN = s.OWN, AGE = s.AGE, PR = s.PR, NZ = s.NZ, CAND = s.CAND, RES = s.RES;
  const r0 = (wy & 255) * W;
  const k = band(s, wy), ku = band(s, wy - 1);
  const edge = ku !== k;
  const hold = 256 - ((s.leak1 * 3) >> 1);
  // the three rows under the top edge of this row's band, where cells pile up when held
  const top = k === 0 ? 0 : -k * s.bh;
  const dd = wy - top;
  const DF = dd === 0 ? 256 : dd === 1 ? 150 : dd === 2 ? 70 : 0;
  const ra = ((top - 1) & 255) * W, re = (top & 255) * W;
  const kup = band(s, top - 1);
  const T = s.T;
  for (let x = 0; x < W; x++) {
    const i = r0 + x;
    const L = OWN[i];
    let r, g, b;
    if (L) {
      const a = AGE[i];
      const br = (BRT[a] * s.BT[i]) >> 8;
      r = (s.LR[L] * br) >> 8;
      g = (s.LG[L] * br) >> 8;
      b = (s.LB[L] * br) >> 8;
      let wb = WB[a];
      if (DF && hold > 0 && OWN[ra + x] === 0 && OWN[re + x] && kup > RES[L]) {
        // held under the edge of a band: piled up and brighter, more so the longer the edge
        // cell has waited, with a slow shimmer along it
        const sh = 80 + (((SIN[(T * 5 + x * 40 + dd * 96) & 1023] + 16384) * 70) >> 15);
        const ag = AGE[re + x];
        const fac = 96 + (ag < 32 ? ag : 32) * 5;
        const pw = (((((sh * hold) >> 8) * fac) >> 8) * DF) >> 8;
        if (pw > wb) wb = pw;
        const bo = 256 + ((60 * DF) >> 8);
        r = (r * bo) >> 8;
        g = (g * bo) >> 8;
        b = (b * bo) >> 8;
      }
      if (wb) {
        r += ((255 - (r > 255 ? 255 : r)) * wb) >> 8;
        g += ((255 - (g > 255 ? 255 : g)) * wb) >> 8;
        b += ((255 - (b > 255 ? 255 : b)) * wb) >> 8;
      }
    } else {
      r = 3;
      g = 4;
      b = 8;
      if (edge) {
        r = 26;
        g = 34;
        b = 50;
      }
      const p = PR[i];
      if (p) {
        const th = (THB * (256 + (((NZ[i] - 128) * s.jit) >> 7))) >> 8;
        let f = ((p >> 8) * RCP[(th >> 8) & 255]) >> 8;
        f = f > 255 ? 255 : f;
        const C = CAND[i];
        r += (s.LR[C] * f * 150) >> 16;
        g += (s.LG[C] * f * 150) >> 16;
        b += (s.LB[C] * f * 150) >> 16;
      }
    }
    out[x * 3] = r > 255 ? 255 : r;
    out[x * 3 + 1] = g > 255 ? 255 : g;
    out[x * 3 + 2] = b > 255 ? 255 : b;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const s = params.st;
  const v0 = s.VT >> 8, fr = s.VT & 255;
  let A = s.rowA, B = s.rowB;
  rowColours(s, v0, A);
  for (let y = 0; y < H; y++) {
    if (fr) {
      rowColours(s, v0 + y + 1, B);
      for (let x = 0; x < W; x++) {
        const k = x * 3;
        display.setPixel(
          x, y,
          A[k] + (((B[k] - A[k]) * fr) >> 8),
          A[k + 1] + (((B[k + 1] - A[k + 1]) * fr) >> 8),
          A[k + 2] + (((B[k + 2] - A[k + 2]) * fr) >> 8),
        );
      }
      const t = A;
      A = B;
      B = t;
    } else {
      for (let x = 0; x < W; x++) display.setPixel(x, y, A[x * 3], A[x * 3 + 1], A[x * 3 + 2]);
      if (y < H - 1) rowColours(s, v0 + y + 1, A);
    }
  }
}
