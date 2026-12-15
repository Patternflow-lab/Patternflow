// ===== Patternflow pattern =====
// Title:   Yeontan
// Family:  yeontan
// Idea:    Fire climbs a stack of holed coal blocks by their holes: the hot gas runs up each hole ahead of the burning, so a block catches from below along its holes first, glows up through its body and pales to ash while the block above it catches, and when the bottom one is spent it drops out, the stack settles a block lower and a new black one is lowered on top.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Korean yeontan, the holed anthracite briquette of the home stoves, from the nine-hole gugongtan to the 22-hole block, stacked so the holes line up and changed from below when the bottom one is spent, from memory; original, pattern round 522; the stove is drawn cut through its middle, each block's holes are placed in rings and cut by that plane, and each column of a block carries its own burning front that climbs fastest where a hole gives it air
// Round:   522
// ===============================
// @matrix 64x128
// @knobs Vent=-1..1, Flues=0..4, Align=-1..1, Clay=-1..1
//
// Knob 1: Vent. How far the air door under the stove is open. At -1 it is nearly shut and the fire is banked: the blocks glow a dull deep red, the holes barely flicker and a block lasts minutes; at the opening the holes burn orange with tongues of flame running up them and blue flame stands over the top; at 1 the stove roars, the holes go yellow-white, flames run the length of each block and the blocks burn through in half the time.
// Knob 2: Flues. How the blocks are holed: nine wide holes at 0, nineteen at 1, twenty-two at the opening, twenty-five at 3 and thirty-one narrow ones at 4.
// Knob 3: Align. How carefully the holes of each new block are lined up with the one under it. At -1 every block sits turned at random, the cut finds different holes in each and the fire has to start each block from its face; at the opening they are near enough that most holes run on; at 1 the holes run straight through the whole stack and the flames pass from block to block up them.
// Knob 4: Clay. How much clay is in the coal. At -1 the blocks burn hot and fast and their ash is grey and soft and sinks under the weight above, so the stack settles as it burns; at the opening the ash is rose-grey and gives a little; at 1 they burn slow and red and the ash stands up stiff and pink, holes and all.
//
// The stove. A tall stove is cut down its middle: a clay liner on either side that warms where the fire is next to it, an iron grate at the bottom, and three blocks stacked on the grate. Each block shows its holes as dark flues in the cut, and its burning as a front that starts at its bottom, runs ahead up the flues, where the air comes from, and trails in the coal between them. Behind the front the coal glows orange, then red, then cools to ash. When the flames up a flue reach the top of a block they run on into the block above if a hole is there, which is how a block catches; out of the top block they burn blue. The air the stove draws wanders and now and then a gust brightens it all. When the bottom block is all ash it drops out of the stove, the blocks above fall onto the grate, and a new black block is lowered onto the top; the fall stirs the fire and throws up a little ash.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const BW = 44; // a block's width in LEDs
const BH = 36; // and its height
const NC = BW * BH;
const NB = 5; // blocks at most: three stacked, one leaving, one coming
const BX = 10; // the screen column of a block's first column
const GRATE = 120; // the screen row the bottom block stands on
const RB = 22 << 8; // block radius, LED Q8
const Q = 4096; // a row in front units
const LAG = 6144; // a column's front trails its neighbour's by at most a row and a half
const BURN = 16384; // cell: 1 .. BURN-1 burning, BURN .. CMAX cooling
const ASHV = 24576; // cool enough to count as ash and give under the weight
const CMAX = 32767;
const NP = 40; // sparks and ash
const PREFILL = 9000; // steps at most before the panel shows

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[(a >> 4) & 1023];
const cosq = (a) => SIN[((a >> 4) + 256) & 1023];

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a smooth flicker, 0..255, built from a fixed sequence so it is the same on every panel
const NZ = new Int32Array(256);
{
  let s = 2463534242;
  const raw = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    raw[i] = s & 255;
  }
  for (let k = 0; k < 3; k++) {
    const t = new Int32Array(256);
    for (let i = 0; i < 256; i++) t[i] = (raw[(i + 255) & 255] + 2 * raw[i] + raw[(i + 1) & 255]) >> 2;
    for (let i = 0; i < 256; i++) raw[i] = t[i];
  }
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < 256; i++) {
    if (raw[i] < lo) lo = raw[i];
    if (raw[i] > hi) hi = raw[i];
  }
  for (let i = 0; i < 256; i++) NZ[i] = Math.floor(((raw[i] - lo) * 255) / (hi - lo));
}
// the grain of the coal and the ash, 0..15
const TEX = new Int32Array(256);
for (let i = 0; i < 256; i++) TEX[i] = (Math.imul(i, 2654435761) >>> 24) & 15;

// the eye's response to the summed light, 0..1023 -> 0..255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = i < 140 ? i : 140 + Math.floor(((i - 140) * 130) / (i - 140 + 200));
  TM[i] = v > 255 ? 255 : v;
}

// the five ways Flues holes a block: hole radius, then rings of [holes, radius, turn]
const LAYOUTS = [
  [870, [1, 0, 0], [8, 3072, 0]],
  [540, [1, 0, 0], [6, 2100, 0], [12, 3940, 683]],
  [500, [1, 0, 0], [7, 2150, 0], [14, 4100, 585]],
  [460, [1, 0, 0], [8, 2150, 0], [16, 4150, 512]],
  [372, [1, 0, 0], [10, 1900, 0], [20, 4000, 410]],
];
const HN = new Int32Array(5); // holes in each layout
const HA = new Int32Array(5); // hole radius
const HS = new Int32Array(5); // first hole
const HR = new Int32Array(160);
const HT = new Int32Array(160);
{
  let n = 0;
  for (let l = 0; l < 5; l++) {
    const lay = LAYOUTS[l];
    HA[l] = lay[0];
    HS[l] = n;
    for (let k = 1; k < lay.length; k++) {
      const c = lay[k][0];
      for (let j = 0; j < c; j++) {
        HR[n] = lay[k][1];
        HT[n] = (Math.floor((j * 16384) / c) + lay[k][2]) & 16383;
        n++;
      }
    }
    HN[l] = n - HS[l];
  }
}

// the colour of the burning, as a block's cells go from catching to cold ash
const ANCH = [
  [0, 1150, 360, 105],
  [6, 937, 163, 35],
  [32, 395, 93, 14],
  [80, 163, 46, 7],
  [127, 93, 21, 5],
];

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rmod = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    phiB: 0,
    wp1: 0,
    wp2: 0,
    fp1: 0,
    fp2: 0,
    gustT: 0,
    gustP: -1,
    gustL: 0,
    gustA: 0,
    flare: 0,
    vf: 256,
    swaps: 0,
    since: 0,
    delay: 0,
    tend: -1,
    nst: 0,
    ent: -1,
    lev: -1,
    ord: new Int32Array(NB),
    bon: new Int32Array(NB),
    by: new Int32Array(NB),
    bvy: new Int32Array(NB),
    bmis: new Int32Array(NB),
    bq: new Int32Array(NB),
    bacc: new Int32Array(NB),
    cacc: new Int32Array(NB),
    bseed: new Int32Array(NB),
    blay: new Int32Array(NB),
    bphi: new Int32Array(NB),
    bmax: new Int32Array(NB),
    cv: new Int16Array(NB * NC),
    hf: new Int32Array(NB * BW),
    hr: new Int32Array(NB * BW),
    cov: new Int32Array(NB * BW),
    ox: new Int32Array(NB * BW),
    jit: new Int32Array(NB * BW),
    ash: new Int32Array(NB * BW),
    fb: new Int32Array(NB * BW),
    ft: new Int32Array(NB * BW),
    cout: new Int32Array(NB * BW),
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    pvx: new Int32Array(NP),
    pvy: new Int32Array(NP),
    page: new Int32Array(NP),
    plife: new Int32Array(NP),
    pk: new Int32Array(NP),
    LR: new Int32Array(256),
    LG: new Int32Array(256),
    LB: new Int32Array(256),
    hrow: new Int32Array(H),
    R: new Uint16Array(W * H),
    G: new Uint16Array(W * H),
    B: new Uint16Array(W * H),
  };
}

// where the holes of block b fall in the cut, and how much air each column gets
function holes(st, b, lay, phi) {
  st.blay[b] = lay;
  st.bphi[b] = phi;
  const a = HA[lay];
  const h0 = HS[lay];
  const hn = HN[lay];
  const o = b * BW;
  for (let x = 0; x < BW; x++) {
    st.cov[o + x] = 0;
    st.ox[o + x] = 9999;
  }
  for (let i = h0; i < h0 + hn; i++) {
    const rel = (HT[i] - phi) & 16383;
    const d = (HR[i] * sinq(rel)) >> 14;
    const u = ((HR[i] * cosq(rel)) >> 14) + RB;
    const ad = d < 0 ? -d : d;
    if (ad < a) {
      const hc = isqrt(a * a - d * d);
      const lo = u - hc;
      const hi = u + hc;
      let x0 = lo >> 8;
      let x1 = hi >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > BW - 1) x1 = BW - 1;
      for (let x = x0; x <= x1; x++) {
        const c0 = x << 8;
        const s0 = lo > c0 ? lo : c0;
        const s1 = hi < c0 + 256 ? hi : c0 + 256;
        if (s1 > s0) st.cov[o + x] += s1 - s0;
      }
    }
    for (let x = 0; x < BW; x++) {
      const dx = (x << 8) + 128 - u;
      const dist = isqrt(dx * dx + d * d) - a;
      const dd = dist < 0 ? 0 : dist;
      if (dd < st.ox[o + x]) st.ox[o + x] = dd;
    }
  }
  for (let x = 0; x < BW; x++) {
    if (st.cov[o + x] > 256) st.cov[o + x] = 256;
    let v = 256 - ((st.ox[o + x] * 40) >> 8);
    if (v < 40) v = 40;
    st.ox[o + x] = v;
  }
}

function newBlock(st, b, y, state) {
  st.bon[b] = state;
  st.by[b] = y;
  st.bvy[b] = 0;
  st.bmis[b] = rmod(8193) - 4096;
  st.bq[b] = 190 + rmod(141);
  st.bacc[b] = 0;
  st.cacc[b] = 0;
  st.bseed[b] = rmod(256);
  st.blay[b] = -1;
  st.bphi[b] = 0;
  st.bmax[b] = BH << 8;
  for (let i = 0; i < NC; i++) st.cv[b * NC + i] = 0;
  for (let x = 0; x < BW; x++) {
    const i = b * BW + x;
    st.hf[i] = 0;
    st.hr[i] = 0;
    st.jit[i] = 190 + rmod(131);
    st.ash[i] = 0;
    st.fb[i] = 0;
    st.ft[i] = 0;
    st.cout[i] = 0;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.phiB = rmod(16384);
  st.wp1 = rmod(16384 << 10);
  st.wp2 = rmod(16384 << 10);
  st.gustT = 6000 + rmod(12000);
  for (let k = 0; k < 3; k++) {
    newBlock(st, k, (GRATE - k * BH) << 8, 1);
    st.ord[k] = k;
  }
  st.nst = 3;
  for (let x = 0; x < BW; x++) st.hf[x] = 1;
  st.built = true;
}

function spawn(st, kind, x, y, vx, vy, life) {
  for (let k = 0; k < NP; k++) {
    if (st.plife[k] > 0) continue;
    st.pk[k] = kind;
    st.px[k] = x;
    st.py[k] = y;
    st.pvx[k] = vx;
    st.pvy[k] = vy;
    st.page[k] = 0;
    st.plife[k] = life;
    return;
  }
}

function step(st, ms) {
  // the air the stove draws: the vent, a slow wander, gusts, and a stir after a fall
  const k1 = st.k1s;
  let vb = k1 < 0 ? 256 + ((k1 * 216) >> 12) : 256 + ((k1 * 384) >> 12);
  st.wp1 = (st.wp1 + ms * 173) % (16384 << 10);
  st.wp2 = (st.wp2 + ms * 111) % (16384 << 10);
  const wander = (sinq(st.wp1 >> 10) * 32 + sinq(st.wp2 >> 10) * 24) >> 14;
  let g = 0;
  if (st.gustP < 0) {
    st.gustT -= ms;
    if (st.gustT <= 0) {
      st.gustP = 0;
      st.gustL = 1500 + rmod(4000);
      st.gustA = 50 + rmod(110);
    }
  } else {
    st.gustP += ms;
    if (st.gustP < 500) g = (st.gustA * st.gustP) / 500 | 0;
    else if (st.gustP < 500 + st.gustL) g = (st.gustA * (500 + st.gustL - st.gustP)) / st.gustL | 0;
    else {
      st.gustP = -1;
      st.gustT = 9000 + rmod(20000);
    }
  }
  if (st.flare > 0) st.flare -= (st.flare * ms) / 900 | 0 || 1;
  const vf = (vb * (256 + wander + g + st.flare)) >> 8;
  st.vf = vf;
  const k3 = st.k3s;
  const k4 = st.k4s;
  let lay = (st.k2s + 2048) >> 12;
  if (lay < 0) lay = 0;
  if (lay > 4) lay = 4;
  const u = 4096 - k3; // 0 .. 8192, 8192 at Align -1
  const spr = (((u * u) >> 13) * u) >> 13; // a whole turn either way at -1, a sixteenth at the opening, none at 1
  const cr = k4 < 0 ? 256 - ((k4 * 84) >> 12) : 256 - ((k4 * 76) >> 12);
  const sl = k4 < 0 ? 45 - ((k4 * 60) >> 12) : 45 - ((k4 * 45) >> 12);
  const fl = ((vf * 9 * Q) >> 8) > 26 * Q ? 26 * Q : (vf * 9 * Q) >> 8;
  st.fp1 = (st.fp1 + ms * 47) & ((256 << 8) - 1);
  st.fp2 = (st.fp2 + ms * 29) & ((256 << 8) - 1);

  // where the holes are: each block set on the one under it, off by its own miss
  let pp = st.phiB;
  for (let o = 0; o <= st.nst; o++) {
    const b = o < st.nst ? st.ord[o] : st.ent;
    if (b < 0) break;
    const phi = o === 0 ? pp : (pp + ((st.bmis[b] * spr) >> 12)) & 16383;
    pp = phi;
    let dphi = phi - st.bphi[b];
    if (dphi < 0) dphi = -dphi;
    if (st.blay[b] !== lay || dphi >= 4) holes(st, b, lay, phi);
  }

  // the blocks fall onto what is under them
  let rest = GRATE << 8;
  for (let o = 0; o < st.nst; o++) {
    const b = st.ord[o];
    if (st.by[b] < rest) {
      if (rest - st.by[b] < 64 && st.bvy[b] === 0) st.by[b] = rest;
      else {
        st.bvy[b] += (12 * ms) / STEP | 0;
        st.by[b] += (st.bvy[b] * ms) / STEP | 0;
        if (st.by[b] >= rest) {
          st.by[b] = rest;
          if (st.bvy[b] > 150) {
            st.flare = 90;
            for (let k = 0; k < 6; k++)
              spawn(st, 1, (BX + rmod(BW)) << 8, (rest >> 8) - BH + rmod(3) << 8, rmod(129) - 64, -rmod(90), 900 + rmod(900));
          }
          st.bvy[b] = 0;
        }
      }
    } else {
      st.by[b] = rest;
      st.bvy[b] = 0;
    }
    rest = st.by[b] - st.bmax[b];
  }
  if (st.ent >= 0) {
    const b = st.ent;
    st.by[b] += (90 * ms) / STEP | 0;
    if (st.by[b] >= rest) {
      st.by[b] = rest;
      st.bon[b] = 1;
      st.ord[st.nst] = b;
      st.nst++;
      st.ent = -1;
      for (let k = 0; k < 3; k++)
        spawn(st, 1, (BX + rmod(BW)) << 8, ((rest >> 8) - 1) << 8, rmod(97) - 48, -rmod(60), 700 + rmod(700));
    }
  }
  if (st.lev >= 0) {
    const b = st.lev;
    st.bvy[b] += (12 * ms) / STEP | 0;
    st.by[b] += (st.bvy[b] * ms) / STEP | 0;
    if ((st.by[b] >> 8) - BH > H + 2) {
      st.bon[b] = 0;
      st.lev = -1;
    }
  }

  // the fire, block by block from the bottom
  const bft = (vf * cr) >> 8;
  for (let o = 0; o < st.nst; o++) {
    const b = st.ord[o];
    const ob = b * BW;
    const landed = st.bvy[b] === 0;
    const below = o > 0 ? st.ord[o - 1] : -1;
    const touch = below >= 0 && landed && st.bvy[below] === 0;
    if (touch) {
      const lb = below * BW;
      for (let x = 0; x < BW; x++) {
        if (st.hf[ob + x] > 0) continue;
        if (st.hf[lb + x] >= (BH - 1) * Q || st.cout[lb + x] >= 2 * Q) st.hf[ob + x] = 1;
      }
    }
    const sp0 = (40 * ((vf * st.bq[b]) >> 8)) >> 8;
    for (let x = 0; x < BW; x++) {
      const i = ob + x;
      let h = st.hf[i];
      if (h <= 0 || h >= BH * Q) continue;
      let s = (sp0 * (48 + ((st.ox[i] * 208) >> 8))) >> 8;
      s = (s * st.jit[i]) >> 8;
      h += (s * ms) / STEP | 0;
      st.hf[i] = h > BH * Q ? BH * Q : h;
    }
    for (let x = 1; x < BW; x++) {
      const v = st.hf[ob + x - 1] - LAG;
      if (v > st.hf[ob + x]) st.hf[ob + x] = v;
    }
    for (let x = BW - 2; x >= 0; x--) {
      const v = st.hf[ob + x + 1] - LAG;
      if (v > st.hf[ob + x]) st.hf[ob + x] = v;
    }
    // one column's pace wanders
    {
      const i = ob + rmod(BW);
      let j = st.jit[i] + rmod(41) - 20;
      if (j < 170) j = 170;
      if (j > 340) j = 340;
      st.jit[i] = j;
    }
    // the cells burn and cool
    st.bacc[b] += (((2304 * bft) >> 8) * st.bq[b] >> 8) * ms / STEP | 0;
    const ib = st.bacc[b] >> 8;
    st.bacc[b] &= 255;
    st.cacc[b] += ((3584 * (128 + (vf >> 1))) >> 8) * ms / STEP | 0;
    const ic = st.cacc[b] >> 8;
    st.cacc[b] &= 255;
    let as = 0;
    for (let x = 0; x < BW; x++) {
      const i = ob + x;
      let r = st.hr[i];
      while (r < BH && st.hf[i] > r * Q) {
        const c = b * NC + r * BW + x;
        if (st.cv[c] === 0) st.cv[c] = 1;
        r++;
      }
      st.hr[i] = r;
      for (let y = st.ash[i]; y < r; y++) {
        const c = b * NC + y * BW + x;
        let v = st.cv[c];
        v += v < BURN ? ib : ic;
        st.cv[c] = v > CMAX ? CMAX : v;
      }
      let a = st.ash[i];
      while (a < r && st.cv[b * NC + a * BW + x] >= ASHV) a++;
      st.ash[i] = a;
      as += a;
    }
    // the ash gives under the weight above it, the whole block together
    st.bmax[b] = (BH << 8) - ((as * sl) / BW | 0);
    // the flames up the flues
    for (let x = 0; x < BW; x++) {
      const i = ob + x;
      const cin = touch ? st.cout[below * BW + x] : 0;
      st.fb[i] = 0;
      st.ft[i] = 0;
      st.cout[i] = 0;
      if (st.cov[i] < 24) continue;
      const h = st.hf[i];
      if (h <= 0 && cin <= 0) continue;
      const lf = (fl * st.cov[i]) >> 8;
      let top = 0;
      if (h > 0) {
        if (h < BH * Q) top = h + lf;
        else {
          const tc = st.cv[b * NC + (BH - 1) * BW + x];
          const f = tc > 0 && tc < BURN ? (BURN - tc) >> 6 : 0;
          top = BH * Q + ((lf * f) >> 8);
        }
      }
      if (cin > top) top = cin;
      st.fb[i] = h > 0 ? (h < BH * Q ? h : BH * Q) : 0;
      st.ft[i] = top;
      st.cout[i] = top > BH * Q ? top - BH * Q : 0;
    }
  }

  // the bottom block, all ash, drops out and a new one is lowered on top
  if (st.delay > 0) st.delay -= ms;
  st.since += ms;
  if (st.lev < 0 && st.ent < 0 && st.nst >= 2) {
    const b0 = st.ord[0];
    let done = true;
    for (let x = 0; x < BW; x++)
      if (st.ash[b0 * BW + x] < BH) {
        done = false;
        break;
      }
    if (done && st.tend < 0) st.tend = 1500 + rmod(9000);
    else if (done) st.tend -= ms;
    if (done && st.tend <= 0) {
      st.tend = -1;
      st.lev = b0;
      st.bon[b0] = 2;
      st.bvy[b0] = 0;
      for (let o = 1; o < st.nst; o++) st.ord[o - 1] = st.ord[o];
      st.nst--;
      st.phiB = st.bphi[st.ord[0]];
      st.delay = 900 + rmod(14000);
      st.swaps++;
      st.since = 0;
      for (let k = 0; k < 5; k++) spawn(st, 1, (BX + rmod(BW)) << 8, (GRATE - 2) << 8, rmod(161) - 80, -rmod(120), 1000 + rmod(800));
    }
  }
  if (st.ent < 0 && st.nst < 3 && st.delay <= 0) {
    let b = -1;
    for (let k = 0; k < NB; k++)
      if (st.bon[k] === 0) {
        b = k;
        break;
      }
    if (b >= 0) {
      newBlock(st, b, rest - (44 << 8), 3);
      st.ent = b;
      const phi = (st.bphi[st.ord[st.nst - 1]] + ((st.bmis[b] * spr) >> 12)) & 16383;
      holes(st, b, lay, phi);
    }
  }

  // sparks off the blue flame over the top, and the ash in the air
  if (st.nst > 0) {
    const t = st.ord[st.nst - 1];
    const x = rmod(BW);
    const c = st.cout[t * BW + x];
    if (c > Q && (rnd() & 1023) < vf >> 2)
      spawn(st, 0, (BX + x) << 8, ((st.by[t] - st.bmax[t]) >> 8) - rmod((c >> 12) + 1) << 8, rmod(65) - 32, -(50 + rmod(110)), 500 + rmod(800));
  }
  for (let k = 0; k < NP; k++) {
    if (st.plife[k] <= 0) continue;
    st.page[k] += ms;
    if (st.page[k] >= st.plife[k]) {
      st.plife[k] = 0;
      continue;
    }
    if (st.pk[k] === 0) {
      st.pvx[k] += rmod(17) - 8;
      st.pvy[k] -= 1;
    } else {
      st.pvx[k] -= st.pvx[k] >> 4;
      st.pvy[k] += 2;
      if (st.pvy[k] > 40) st.pvy[k] = 40;
    }
    st.px[k] += (st.pvx[k] * ms) / STEP | 0;
    st.py[k] += (st.pvy[k] * ms) / STEP | 0;
  }
}

// the stove as it stood when the panel came on: a while after the last change of block
function prefill(st) {
  for (let k = 0; k < PREFILL; k++) {
    step(st, STEP);
    if (st.swaps > 0 && st.since >= 12000 && st.nst === 3 && st.ent < 0 && st.lev < 0) break;
  }
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st, STEP);
  }
}

// the burning's colours for this frame: brighter and yellower as the stove draws harder
function buildLut(st) {
  const vf = st.vf;
  const k4 = st.k4s;
  let vb = 80 + ((vf * 140) >> 8);
  if (vb > 420) vb = 420;
  vb = (vb * (256 - ((k4 * 36) >> 12))) >> 8;
  // ash: rose-grey with clay, paler grey without
  const t = (4096 - k4) >> 5; // 0 .. 256, 256 at Clay -1
  const ar = 60 + ((12 * t) >> 8);
  const ag = 44 + ((26 * t) >> 8);
  const ab = 40 + ((26 * t) >> 8);
  for (let i = 0; i < 128; i++) {
    let k = 0;
    while (k < 3 && ANCH[k + 1][0] < i) k++;
    const a0 = ANCH[k];
    const a1 = ANCH[k + 1];
    const f = (((i - a0[0]) << 8) / (a1[0] - a0[0])) | 0;
    const r = a0[1] + (((a1[1] - a0[1]) * f) >> 8);
    const g = a0[2] + (((a1[2] - a0[2]) * f) >> 8);
    const b = a0[3] + (((a1[3] - a0[3]) * f) >> 8);
    st.LR[i] = (r * vb) >> 8;
    st.LG[i] = (g * vb) >> 8;
    st.LB[i] = (b * vb) >> 8;
  }
  for (let i = 128; i < 256; i++) {
    const q = i - 128;
    const e = ((127 - q) * (127 - q)) >> 6; // 252 .. 0
    const s = q > 90 ? 256 : (q * 256) / 90 | 0;
    st.LR[i] = ((((93 * e) >> 8) * vb) >> 8) + ((ar * s) >> 8);
    st.LG[i] = ((((21 * e) >> 8) * vb) >> 8) + ((ag * s) >> 8);
    st.LB[i] = ((((5 * e) >> 8) * vb) >> 8) + ((ab * s) >> 8);
  }
  return vb;
}

function addp(st, x, y, a, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const p = y * W + x;
  let v = st.R[p] + ((r * a) >> 8);
  st.R[p] = v > 1023 ? 1023 : v;
  v = st.G[p] + ((g * a) >> 8);
  st.G[p] = v > 1023 ? 1023 : v;
  v = st.B[p] + ((b * a) >> 8);
  st.B[p] = v > 1023 ? 1023 : v;
}

function splat(st, x, y, a, r, g, b) {
  const xi = x >> 8;
  const yi = y >> 8;
  const fx = x & 255;
  const fy = y & 255;
  addp(st, xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  addp(st, xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  addp(st, xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  addp(st, xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

function drawBlock(st, b, vb) {
  const ob = b * BW;
  const yb = (st.by[b] + 128) >> 8; // the row under the block
  const hb = yb - ((st.by[b] - st.bmax[b] + 128) >> 8);
  if (hb <= 0) return;
  const rsc = ((BH << 16) / hb) | 0;
  const seed = st.bseed[b];
  const f1 = st.fp1 >> 8;
  const f2 = st.fp2 >> 8;
  for (let x = 0; x < BW; x++) {
    const i = ob + x;
    const sx = BX + x;
    const cov = st.cov[i];
    const hf = st.hf[i];
    const fb = st.fb[i];
    const ft = st.ft[i];
    const fspan = ft - fb;
    const edge = x === 0 || x === BW - 1;
    for (let d = 0; d < hb; d++) {
      const y = yb - 1 - d;
      if (y < 0) break;
      if (y >= H) continue;
      let sr = (d * rsc) >> 16;
      if (sr > BH - 1) sr = BH - 1;
      const v = st.cv[b * NC + sr * BW + x];
      const tx = TEX[(x * 37 + sr * 11 + seed) & 255];
      let r;
      let g;
      let bl;
      if (v === 0) {
        r = 26 + (tx >> 1);
        g = 26 + (tx >> 1);
        bl = 31 + (tx >> 1);
        if (hf > 0) {
          const dist = sr * Q - hf;
          if (dist < 3 * Q) {
            const pre = (((3 * Q - dist) >> 6) * vb) >> 8;
            r += (pre * 3) >> 2;
            g += pre >> 4;
          }
        }
      } else {
        const li = v >> 7;
        r = st.LR[li];
        g = st.LG[li];
        bl = st.LB[li];
        if (v >= BURN) {
          const k = 248 + (tx >> 1);
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          bl = (bl * k) >> 8;
        }
      }
      if (cov > 0) {
        // into the flue: its far wall, hotter than the cut face, and the flame in it
        let hr2;
        let hg;
        let hb2;
        if (v > 0 && v < BURN) {
          const lj = v >> 9;
          hr2 = (st.LR[lj] * 9) >> 3;
          hg = (st.LG[lj] * 9) >> 3;
          hb2 = st.LB[lj];
        } else {
          hr2 = (r * 5) >> 3;
          hg = (g * 5) >> 3;
          hb2 = (bl * 5) >> 3;
        }
        const yq = sr * Q + 2048;
        if (fspan >= 16 && yq >= fb && yq < ft) {
          const t = (((yq - fb) >> 4) * 256) / (fspan >> 4) | 0;
          const n1 = NZ[(sr * 9 + x * 37 - f1 * 3) & 255];
          const n2 = NZ[(sr * 5 + x * 71 - f2 * 2) & 255];
          let a = ((256 - t) * (90 + ((n1 + n2) * 166 >> 9))) >> 8;
          a = (a * vb) >> 8;
          hr2 += (900 * a) >> 8;
          hg += ((520 - ((t * 300) >> 8)) * a) >> 8;
          hb2 += ((150 - ((t * 140) >> 8)) * a) >> 8;
        }
        r = (r * (256 - cov) + hr2 * cov) >> 8;
        g = (g * (256 - cov) + hg * cov) >> 8;
        bl = (bl * (256 - cov) + hb2 * cov) >> 8;
      }
      if (edge || d === hb - 1) {
        r = (r * 3) >> 2;
        g = (g * 3) >> 2;
        bl = (bl * 3) >> 2;
      }
      const p = y * W + sx;
      st.R[p] = r > 1023 ? 1023 : r;
      st.G[p] = g > 1023 ? 1023 : g;
      st.B[p] = bl > 1023 ? 1023 : bl;
      if (x === 0 || x === BW - 1) {
        const hv = v > 0 && v < BURN ? st.LR[v >> 7] : 0;
        if (hv > st.hrow[y]) st.hrow[y] = hv;
      }
    }
  }
}

// blue flame out of the holes of a block with nothing on it
function drawOpen(st, b, vb) {
  const ob = b * BW;
  const top = (st.by[b] - st.bmax[b] + 128) >> 8;
  const f1 = st.fp1 >> 8;
  for (let x = 0; x < BW; x++) {
    const c = st.cout[ob + x];
    if (c <= 0) continue;
    let h = c >> 12;
    if (h > 16) h = 16;
    const sx = BX + x;
    for (let dy = 0; dy <= h; dy++) {
      const y = top - 1 - dy;
      if (y < 0) break;
      const t = ((dy << 20) / (c > 16 * Q ? 16 * Q : c)) | 0;
      if (t >= 256) break;
      const n = NZ[(dy * 13 + x * 29 - f1 * 4) & 255];
      let a = ((256 - t) * (110 + ((n * 146) >> 8))) >> 8;
      a = (a * vb) >> 8;
      addp(st, sx, y, a, 70 + ((t * 120) >> 8), 110 - ((t * 60) >> 8), 330 - ((t * 120) >> 8));
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const vb = buildLut(st);
  for (let p = 0; p < W * H; p++) {
    st.R[p] = 0;
    st.G[p] = 0;
    st.B[p] = 0;
  }
  for (let y = 0; y < H; y++) st.hrow[y] = 0;
  // the grate and the ash pan under it
  for (let x = BX - 1; x <= BX + BW; x++) {
    const bar = x % 3 !== 0;
    let p = GRATE * W + x;
    st.R[p] = bar ? 26 : 4;
    st.G[p] = bar ? 24 : 3;
    st.B[p] = bar ? 26 : 3;
    for (let y = GRATE + 1; y < H; y++) {
      p = y * W + x;
      const ah = (y - GRATE) * 4;
      st.R[p] = 6 + ah;
      st.G[p] = 4 + ((ah * 3) >> 2);
      st.B[p] = 4 + ((ah * 3) >> 2);
    }
  }
  for (let b = 0; b < NB; b++) if (st.bon[b] !== 0) drawBlock(st, b, vb);
  // the liner, warm where the fire stands next to it
  for (let k = 0; k < 3; k++) {
    let a = st.hrow[0];
    for (let y = 1; y < H - 1; y++) {
      const c = st.hrow[y];
      st.hrow[y] = (a + 2 * c + st.hrow[y + 1]) >> 2;
      a = c;
    }
  }
  for (let y = 0; y < H; y++) {
    const hv = st.hrow[y] >> 3;
    for (let s = 0; s < 2; s++) {
      for (let k = 0; k < 6; k++) {
        const x = s === 0 ? BX - 1 - k : BX + BW + k;
        const p = y * W + x;
        if (k === 0) {
          st.R[p] += (hv * 3) >> 1;
          st.G[p] += (hv * 3) >> 3;
          continue;
        }
        const heat = (hv * (7 - k)) >> 3;
        st.R[p] = 22 + heat;
        st.G[p] = 16 + (heat >> 2);
        st.B[p] = 14 + (heat >> 3);
        if (k === 5) {
          st.R[p] = 12;
          st.G[p] = 12;
          st.B[p] = 14;
        }
      }
    }
  }
  if (st.nst > 0) drawOpen(st, st.ord[st.nst - 1], vb);
  for (let k = 0; k < NP; k++) {
    if (st.plife[k] <= 0) continue;
    const f = 256 - ((st.page[k] << 8) / st.plife[k] | 0);
    if (st.pk[k] === 0) splat(st, st.px[k], st.py[k], f, 700, 300 + f, 60);
    else splat(st, st.px[k], st.py[k], (f * 160) >> 8, 70, 62, 58);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = st.R[p];
      let g = st.G[p];
      let b = st.B[p];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
