// ===== Patternflow pattern =====
// Title:   Caprock Hoodoos
// Family:  hoodoo
// Idea:    Sandstone hoodoos stand in two rows against a violet dusk with banded mesas fading blue behind them, a low sun lays long shadows across the ground and over the shafts while cloud shadows and dust glide between them, and now and then a pillar's neck wears down to nothing, its dark caprock tilts, falls, bounces and breaks into rubble, and a low mound somewhere else grows into the next pillar.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Hoodoo (tent rock) erosion, caprock-protected pillars of Bryce Canyon and Goblin Valley (geomorphology, long known); the pillar profiles, shadows and sky original, pattern round 340
// Round:   340
// ===============================
// @matrix 64x128
// @knobs Caprock=-1..1, Strata=1..8, Sun=0..2, Gullies=-1..1
//
// Knob 1: Caprock. The shape of every pillar from the cap down. At -1 the cap is 3 rows thick and no wider than its neck, and the shaft is a spire that flares by 70 percent at its foot and stands 15 percent taller than at 0. At 0, the opening, the cap is 5 rows thick and hangs about 4 LED over each side of the neck on the near rank. At 1 it is a slab 7 rows thick that hangs about 8 LED over, on shafts 14 percent shorter. The far mesas wear the same cap as a dark top edge, 1 row at -1 and 6 at 1. Moving the knob rebuilds every pillar's profile at once, and the cap that falls next is the size it was.
// Knob 2: Strata. How thick the beds of rock are. The near pillars have beds 16 rows thick at 1, 8 rows at 2, the opening, 4 at 4 and 2 at 8, and the far rank's are a third thinner. The mesas carry the same beds (18 rows at 1, 2 at 8) and so does the ground, where a bed shows as a bench that is thicker toward the viewer. Beds thicker than 4 rows have a lit edge on top and a dark one under, like ledges; thinner ones are plain stripes.
// Knob 3: Sun. Where the sun stands on its arc from the left horizon (0) over its highest point (1) to the right horizon (2). At 0, the opening, it is a disc 5 LED in from the left edge about 20 rows above the horizon: shadows run to the right across the ground, the left face of each shaft is lit, the sky is apricot at the horizon and violet above. At 1 the sun is overhead in the middle of the frame, the shadows are short stubs and both faces are lit alike. At 2 it mirrors 0. Three sines of 215, 330 and 614 s lift and lower the sun by up to 30 percent of its height on top of that, so the shadows never come back the same length.
// Knob 4: Gullies. How many pillars stand and how deep the ground is scored under them. 3 pillars below -0.6, 4 up to -0.2, 5 at the opening, 6 from 0.2, 7 from 0.5, 8 from 0.7 and 9 from 0.8, each with a gully running toward the viewer from its foot: 17 percent darker than the ground at -1 and 56 percent at 1. Raising it grows the new pillars as low mounds over 30 to 50 s. Lowering it sets the most worn neck to let go, so the cap falls within seconds.
//
// The picture. The top third is sky. Cirrus lit from below drifts across it, and the sun is a disc with a halo that deepens the dusk when it stands low. Three ranks of flat-topped mesas stand on the horizon, banded and faded toward blue by the air, the far rank the palest. Two ranks of pillars stand on the ground, the far rank small and hazy and the near rank tall, each shaft banded cream, orange and red, lit on the sun's side and cool on the other, topped by a dark caprock with a lit upper edge. The shadows are drawn the way the sun throws them: the pillar's outline mapped along the ground, so the cap's shadow is a wide head at the end of the thin neck's shadow. A cap's overhang shades the neck under it, deeper when the sun is higher.
//
// What moves. Cloud shadows glide over the ground at about 3 LED a second as two lattices of broad dark bands, over the shafts more lightly and over the mesas as the second lattice alone, and dust drifts along the sun's rays. Each pillar's neck wears thinner over 45 to 120 s. When its half width reaches 3 LED the cap tilts for 2.5 s, falls, bounces once and breaks into four rocks that hop and roll to rest and sink after 50 to 90 s. The shaft stays as a stump that crumbles to a 7 row root in about 9 s, and elsewhere a new mound grows to full height in 30 to 50 s so the number of pillars stays what the knob says.
//
// The device twin, caprock-hoodoos.h, draws the same frames: integer arithmetic on tables built at load, the simulation in steps of 1/60 s, and every random number one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. Its shadow scan goes up the slices of a pillar where this one goes along the rows, and gives the same mask.

const W = 64;
const H = 128;
const HZ = 76; // the horizon: ground below, mesas and sky above
const NS = 16; // pillar slots: the standing ones and those on their way out
const NR = 40; // rocks
const MAXH = 96; // rows a pillar can have
const STEP_US = 16666;
const CRIT = 3 << 16; // the neck's half width, Q16 LED, at which the cap lets go
const G = 9; // gravity, Q8 LED a step a step
const TILT_STEPS = 150;
const FALL_MAX = 300;
const GROW_NEW = 5; // rows a new mound starts with
const ROOT_H = 7;

const EMPTY = 0, GROW = 1, STAND = 2, TILT = 3, FALL = 4, STUMP = 5, ROOT = 6;

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}

// integer square root and cube root, for the tables
const isqrt = (n) => {
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
// a flat-topped slab's cross-section: (1 - t^3)^(1/3) in 256ths, t = i / 32
const SUP = new Uint16Array(33);
for (let i = 0; i <= 32; i++) {
  const x = (32768 - i * i * i) * 512;
  let r = 0;
  while ((r + 1) * (r + 1) * (r + 1) <= x) r++;
  SUP[i] = r;
}
// light across a shaft's width, 64 steps from its left edge to its right: +256 facing a sun on the left
const RAMP = new Int16Array(64);
for (let p = 0; p < 64; p++) RAMP[p] = cl((SIN[(((p << 9) / 63) | 0) + 256 & 1023] * 3) >> 7, -256, 256);
// 65536 / width, for the 64 steps across a row of pillar
const INVW = new Int32Array(40);
for (let i = 1; i < 40; i++) INVW[i] = (65536 / i) | 0;
// the sun's halo by squared distance in eighths
const GLOW = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const rq = isqrt(i * 8 * 64);
  GLOW[i] = rq >= 176 ? 0 : (((176 - rq) * (176 - rq) * 255) / 30976) | 0;
}
// the top rows of a stump are worn round
const ROUNDTOP = [150, 190, 215, 232, 244, 252];
// cloud shadows, dust rays and the drift of dust along them
const CLT1 = new Uint8Array(256), CLT2 = new Uint8Array(256), RAYT = new Uint8Array(256), FLOWT = new Uint8Array(256), CIRA = new Uint8Array(256), CIRB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  CLT1[i] = cl((SIN[(i * 4) & 1023] + ((SIN[(i * 5 + 300) & 1023] * 3) >> 2) + (SIN[(i * 7) & 1023] >> 1) - 5000) >> 5, 0, 255);
  CLT2[i] = cl((SIN[(i * 3 + 300) & 1023] + ((SIN[(i * 5 + 90) & 1023] * 3) >> 2) + (SIN[(i * 8) & 1023] >> 1) - 4000) >> 5, 0, 255);
  CIRA[i] = cl((SIN[(i * 4 + 50) & 1023] + ((SIN[(i * 7 + 200) & 1023] * 3) >> 2) + (SIN[(i * 9) & 1023] >> 1) - 1000) >> 6, 0, 255);
  CIRB[i] = cl((SIN[(i * 3 + 400) & 1023] + ((SIN[(i * 5 + 100) & 1023] * 3) >> 2) + (SIN[(i * 8) & 1023] >> 1) + 2000) >> 6, 0, 255);
  RAYT[i] = cl((SIN[(i * 7) & 1023] + (SIN[(i * 11 + 301) & 1023] >> 1) + (SIN[(i * 17 + 40) & 1023] >> 2) - 3000) >> 6, 0, 255);
  FLOWT[i] = cl((SIN[(i * 5 + 90) & 1023] + (SIN[(i * 9 + 500) & 1023] >> 1) + (SIN[(i * 13) & 1023] >> 2) - 1500) >> 5, 0, 255);
}

// colours. Sky stops by row for a low sun (A) and a higher one (B); ground stops; mesa bases.
const SKY_Y = [0, 22, 42, 60, 76];
const SKY_A = [58, 36, 112, 112, 62, 146, 206, 104, 140, 255, 150, 108, 255, 196, 126];
const SKY_B = [86, 92, 176, 140, 128, 200, 214, 156, 188, 255, 190, 150, 255, 224, 176];
const SKYA = new Uint8Array((HZ + 1) * 3), SKYB = new Uint8Array((HZ + 1) * 3);
for (let y = 0; y <= HZ; y++) {
  let s = 0;
  while (s < 3 && y > SKY_Y[s + 1]) s++;
  const t = (((y - SKY_Y[s]) * 256) / (SKY_Y[s + 1] - SKY_Y[s])) | 0;
  for (let c = 0; c < 3; c++) {
    SKYA[y * 3 + c] = SKY_A[s * 3 + c] + (((SKY_A[s * 3 + 3 + c] - SKY_A[s * 3 + c]) * t) >> 8);
    SKYB[y * 3 + c] = SKY_B[s * 3 + c] + (((SKY_B[s * 3 + 3 + c] - SKY_B[s * 3 + c]) * t) >> 8);
  }
}
// how strongly high cloud shows by row, brighter toward the horizon
const CIRAMP = new Uint8Array(HZ + 1);
for (let y = 0; y <= HZ; y++) CIRAMP[y] = 70 + (((y * 90) / HZ) | 0);
const GRD = new Uint8Array((H - HZ) * 3);
{
  const gy = [HZ, 96, 127], gc = [214, 170, 156, 204, 150, 126, 184, 124, 104];
  for (let y = HZ; y < H; y++) {
    const s = y < 96 ? 0 : 1;
    const t = (((y - gy[s]) * 256) / (gy[s + 1] - gy[s])) | 0;
    for (let c = 0; c < 3; c++) GRD[(y - HZ) * 3 + c] = gc[s * 3 + c] + (((gc[s * 3 + 3 + c] - gc[s * 3 + c]) * t) >> 8);
  }
}
const MES = [120, 108, 170, 108, 84, 150, 112, 64, 112]; // far, middle, near
const AIR = [140, 140, 208];
const HAZE = [150, 96, 40]; // how much of the air each rank takes, 256ths
const BM = [0, 60, -40, 80, -64, 26, -16, 54, -52, 38, 72, -30, 16, -66, 44, -34];
const BANDS = [252, 234, 186, 244, 178, 128, 236, 120, 48, 156, 52, 38, 120, 52, 48, 238, 148, 116, 224, 160, 60, 96, 40, 54];
// the stack alternates a pale bed with a dark one: the pale ones, then the dark ones, 16 draws each
const WL = [0, 0, 0, 1, 1, 1, 2, 2, 5, 5, 6, 6, 6, 2, 1, 0];
const WD = [3, 3, 3, 3, 4, 4, 4, 7, 7, 3, 3, 4, 4, 7, 3, 4];
// how far each rock protrudes, Q4 LED: the soft ones are cut back, the hard ones stand out
const HARD = [-10, -4, 0, 6, 10, -5, 0, 12];
const CAPC = [118, 80, 92];
const ROCKC = [150, 106, 98];
// the ground and sky under a shadow, and in its edge
const SMR = [256, 196, 132], SMG = [256, 186, 112], SMB = [256, 236, 196];

function newState() {
  return {
    ready: 0, inited: 0,
    u: 128, uBuilt: -1, sqBuilt: -1, sq: 455, qi: -256, cnt: 6, gd: 128,
    pS1: 0x2468ace1, pS2: 0x13579bdf, pS3: 0x7f4a7c15, pC1: 0, pC2: 0, pD1: 0, pD2: 0,
    acc: 0, sim: 0, rnext: 0,
    top: new Uint8Array(3 * W),
    stack: new Uint8Array(32 * 3), hard: new Int8Array(32),
    // pillar slots
    ph: new Uint8Array(NS), px: new Int16Array(NS), pyr: new Int16Array(NS), psc: new Int16Array(NS),
    pH: new Int16Array(NS), pHe: new Int16Array(NS), pHF: new Int16Array(NS), pwn0: new Int16Array(NS), pwn: new Int32Array(NS),
    prate: new Int32Array(NS), pcap: new Uint8Array(NS), pt: new Int32Array(NS), pgd: new Int32Array(NS),
    pseed: new Int32Array(NS), poff: new Int16Array(NS), pzt: new Int16Array(NS), pct: new Int16Array(NS),
    pcw: new Int16Array(NS), pts: new Int8Array(NS), dirty: new Uint8Array(NS), pwb: new Int16Array(NS),
    plean: new Int16Array(NS), pgx: new Int16Array(NS), pgf: new Int16Array(NS), pgp: new Int16Array(NS), pga: new Int16Array(NS),
    hw: new Uint8Array(NS * MAXH),
    // the falling cap of each slot
    scx: new Int32Array(NS), scy: new Int32Array(NS), svx: new Int32Array(NS), svy: new Int32Array(NS),
    sang: new Int32Array(NS), som: new Int32Array(NS), simp: new Uint8Array(NS),
    scw: new Int16Array(NS), sct: new Int16Array(NS), sgy: new Int32Array(NS), sx0: new Int32Array(NS), sy0: new Int32Array(NS),
    // rocks
    rk: new Uint8Array(NR), rx: new Int32Array(NR), ry: new Int32Array(NR), rvx: new Int32Array(NR), rvy: new Int32Array(NR),
    rrx: new Uint8Array(NR), rry: new Uint8Array(NR), rgy: new Int32Array(NR), rt: new Int32Array(NR),
    order: new Uint8Array(NS), drawn: new Uint8Array(NR),
    // this frame's sun and tables
    sunX: 0, sunY: 0, kfull: 0, kx: 0, dsg: 1, litLeft: 0, mix: 0, glowAmp: 0, dustAmp: 0,
    lc: new Int32Array(3),
    fr: new Int16Array(64), fg: new Int16Array(64), fb: new Int16Array(64),
    skyR: new Uint8Array((HZ + 1) * 3), mesR: new Uint8Array(3 * (HZ + 1) * 3), grdR: new Uint8Array((H - HZ) * 3),
    shade: new Uint8Array((H - HZ) * W), rowMod: new Int16Array(W), rd: new Uint8Array(MAXH),
    cmax: 160,
  };
}

// ---- the world ----

function buildMesas(st) {
  const bases = [HZ - 16, HZ - 24, HZ - 19];
  for (let L = 0; L < 3; L++) {
    let x = 0;
    let prev = bases[L] + 4;
    while (x < W) {
      const wd = 8 + (rnd32() >>> 28);
      const k = rnd32() >>> 30;
      const ht = k === 0 ? bases[L] - 8 : k === 1 ? bases[L] - 3 : k === 2 ? bases[L] + 1 : bases[L] + 5;
      for (let j = 0; j < wd && x < W; j++, x++) st.top[L * W + x] = j === 0 ? (prev + ht) >> 1 : ht;
      prev = ht;
    }
  }
}

function buildStack(st) {
  let a = -1, b = -1;
  for (let k = 0; k < 32; k++) {
    let p = (k & 1 ? WD : WL)[rnd32() >>> 28];
    while (p === a || p === b) p = k & 1 ? (p === 3 ? 4 : p === 4 ? 7 : 3) : (p === 0 ? 1 : p === 1 ? 2 : p === 2 ? 5 : p === 5 ? 6 : 0);
    b = a;
    a = p;
    for (let c = 0; c < 3; c++) st.stack[k * 3 + c] = BANDS[p * 3 + c];
    st.hard[k] = HARD[p];
  }
}

// The pillar's profile: half width in Q4 LED for each row from its foot up, the cap's rows and size.
function buildHW(st, i) {
  const Hh = (st.pH[i] * (294 - ((st.u * 74) >> 8))) >> 8; // the spire stands taller than the mushroom
  st.pHe[i] = Hh;
  const sc = st.psc[i];
  const u = st.u;
  const wn = st.pwn[i] >> 12;
  const base = i * MAXH;
  const hw = st.hw;
  const grow = st.pH[i] >= st.pHF[i] ? 256 : ((st.pH[i] * 256) / st.pHF[i]) | 0;
  let tc = 0, wcap = 0;
  if (st.pcap[i]) {
    tc = (((4 + ((u * 5) >> 8)) * sc) >> 8);
    tc = (tc * (128 + (grow >> 1))) >> 8;
    if (tc < 2) tc = 2;
    if (tc > Hh - 2) tc = Hh - 2;
    const ov = (((u * 150) >> 8) * sc) >> 8;
    wcap = st.pwn0[i] + ov;
    wcap = wn + (((wcap - wn) * (128 + (grow >> 1))) >> 8);
  }
  const zt = Hh - tc;
  st.pzt[i] = zt;
  st.pct[i] = tc;
  st.pcw[i] = wcap;
  const sp = 256 - u;
  const tb = (wn * ((sp * 180) >> 8)) >> 8;
  const FL = ((14 * sc) >> 8) + 1;
  const FA = (44 * sc) >> 8;
  const seed = st.pseed[i];
  const sqi = ((st.sq * 256) / sc) | 0;
  const ha = sqi > 1200 ? 1 : 2; // thin bands protrude half as far
  const zw = ((zt * (35 + (seed & 31))) / 100) | 0;
  const wd = 8 + ((seed >> 5) & 7);
  const yr = st.pyr[i], poff = st.poff[i];
  let neck = wn;
  for (let z = 0; z < zt; z++) {
    // the shaft swells and pinches: six widths up its length, 256ths of the neck
    const f = zt > 1 ? ((z * 1279) / (zt - 1)) | 0 : 0;
    const j = f >> 8;
    const c0 = 210 + (((seed >>> (j * 4 + 9)) & 15) * 6), c1 = j === 4 ? 236 : 210 + (((seed >>> (j * 4 + 13)) & 15) * 6);
    let v = (wn * (c0 + (((c1 - c0) * (f & 255)) >> 8))) >> 8;
    v += zt > 0 ? ((tb * (zt - z)) / zt) | 0 : 0;
    if (z < FL) v += (FA * (FL - z) * (FL - z)) / (FL * FL) | 0;
    v += (Math.imul((seed + Math.imul(z >> 2, 0x3c6ef372)) | 0, 0x9e3779b1) >>> 28) - 8;
    v += (st.hard[(((130 - yr + z) * sqi + poff) >> 12) & 31] * ha) >> 1;
    const dw = z > zw ? z - zw : zw - z;
    if (dw < 9) v -= (wd * (9 - dw)) / 9 | 0;
    if (!st.pcap[i] && Hh - 1 - z < 6) v = (v * ROUNDTOP[Hh - 1 - z]) >> 8;
    v = v < 48 ? 48 : v > 255 ? 255 : v;
    hw[base + z] = v;
    neck = v;
  }
  for (let zc = 0; zc < tc; zc++) {
    const d = 2 * zc + 1 - tc;
    const idx = (((d < 0 ? -d : d) * 32) / tc) | 0;
    let v = (wcap * SUP[idx]) >> 8;
    if (d <= 0 && v < neck) v = neck;
    hw[base + zt + zc] = v < 48 ? 48 : v > 255 ? 255 : v;
  }
  st.pwb[i] = wn;
}

// the next pillar: where, how tall, how thick, how long it will last
function spawn(st, i, grow) {
  let nf = 0, nb = 0;
  for (let j = 0; j < NS; j++)
    if (j !== i && (st.ph[j] === GROW || st.ph[j] === STAND)) {
      if (st.pyr[j] >= 100) nf++;
      else nb++;
    }
  const tf = (st.cnt * 11 + 10) / 20 | 0;
  const front = nf < tf;
  let bestX = 32, bestS = -1;
  for (let k = 0; k < 6; k++) {
    const x = 10 + (rnd32() % 45);
    let s = 99;
    for (let j = 0; j < NS; j++)
      if (j !== i && (st.ph[j] === GROW || st.ph[j] === STAND)) {
        const same = (st.pyr[j] >= 100) === front;
        const d = (x > st.px[j] ? x - st.px[j] : st.px[j] - x) * (same ? 2 : 1);
        if (d < s) s = d;
      }
    if (s > bestS) {
      bestS = s;
      bestX = x;
    }
  }
  const yr = front ? 106 + (rnd32() % 10) : 86 + (rnd32() % 9);
  const sc = 150 + (((yr - 86) * 106) / 30 | 0);
  const hf = ((56 + (rnd32() % 14)) * sc) >> 8;
  const wn0 = 48 + (((28 + (rnd32() % 16)) * sc) >> 8);
  const life = 2700 + (rnd32() % 4500);
  st.px[i] = bestX;
  st.pyr[i] = yr;
  st.psc[i] = sc;
  st.pHF[i] = hf;
  st.pwn0[i] = wn0;
  st.pwn[i] = wn0 << 12;
  st.prate[i] = (((wn0 << 12) - CRIT) / life) | 0;
  st.pcap[i] = 1;
  st.pseed[i] = rnd32() | 0;
  st.poff[i] = rnd32() % 1400;
  st.plean[i] = (rnd32() % 41) - 20;
  st.pgx[i] = (rnd32() % 9) - 4;
  st.pgf[i] = 5 + (rnd32() % 6);
  st.pgp[i] = rnd32() & 1023;
  st.pga[i] = 40 + (rnd32() % 70);
  st.pt[i] = 0;
  if (grow) {
    st.ph[i] = GROW;
    st.pH[i] = GROW_NEW;
    st.pgd[i] = 1800 + (rnd32() % 1200);
  } else {
    st.ph[i] = STAND;
    st.pH[i] = hf;
    const wear = 20 + (rnd32() % 170);
    st.pwn[i] = (wn0 << 12) - ((((wn0 << 12) - CRIT) * wear) >> 8);
  }
  st.dirty[i] = 1;
}

function startTilt(st, i) {
  st.scw[i] = st.pcw[i];
  st.sct[i] = st.pct[i];
  st.sx0[i] = (st.px[i] + (((st.pzt[i] + (st.pct[i] >> 1)) * st.plean[i]) >> 8)) << 8;
  st.sy0[i] = ((st.pyr[i] - st.pzt[i]) << 8) - ((st.pct[i] - 1) << 7);
  st.scx[i] = st.sx0[i];
  st.scy[i] = st.sy0[i];
  st.sang[i] = 0;
  st.som[i] = 0;
  st.simp[i] = 0;
  st.pts[i] = rnd32() >>> 31 ? 1 : -1;
  st.ph[i] = TILT;
  st.pt[i] = 0;
  st.pcap[i] = 0;
  st.pH[i] = ((st.pzt[i] << 8) + 293 - ((st.u * 74) >> 8)) / (294 - ((st.u * 74) >> 8)) | 0;
  st.dirty[i] = 1;
}

function breakCap(st, i) {
  const a = st.scw[i] >> 4;
  const big = st.psc[i] >= 220 ? 1 : 0;
  for (let k = 0; k < 4; k++) {
    const r = st.rnext;
    st.rnext = (r + 1) % NR;
    const vx = (rnd32() % 200) - 100;
    const vy = -(rnd32() % 260);
    const go = (rnd32() % 6) - 1;
    st.rk[r] = 1;
    st.rx[r] = st.scx[i] + (((((k * 2 - 3) * a) << 7) / 3) | 0);
    st.ry[r] = st.scy[i];
    st.rvx[r] = (st.svx[i] >> 1) + vx;
    st.rvy[r] = vy;
    st.rrx[r] = 3 + big + (k & 1);
    st.rry[r] = 2 + big;
    st.rgy[r] = (st.pyr[i] + 2 + go) << 8;
    st.rt[r] = 3000 + (rnd32() % 2400);
  }
  st.ph[i] = STUMP;
  st.pt[i] = 0;
}

function stepSim(st) {
  st.sim++;
  for (let i = 0; i < NS; i++) {
    const ph = st.ph[i];
    if (ph === EMPTY) continue;
    if (ph === GROW) {
      st.pt[i]++;
      const s = ((st.pt[i] * 256) / st.pgd[i]) | 0;
      if (s >= 256) {
        st.ph[i] = STAND;
        st.pH[i] = st.pHF[i];
      } else {
        const e = (s * s * (768 - 2 * s)) >> 16;
        const h = GROW_NEW + (((st.pHF[i] - GROW_NEW) * e) >> 8);
        if (h !== st.pH[i]) {
          st.pH[i] = h;
          st.dirty[i] = 1;
        }
      }
    } else if (ph === STAND) {
      st.pwn[i] -= st.prate[i];
      if (st.pwn[i] <= CRIT) {
        st.pwn[i] = CRIT;
        startTilt(st, i);
      } else if (st.pwn[i] >> 12 !== st.pwb[i]) st.dirty[i] = 1;
    } else if (ph === TILT) {
      const t = ++st.pt[i];
      const s = ((t * 256) / TILT_STEPS) | 0;
      const e = (s * s * (768 - 2 * s)) >> 16;
      const ts = st.pts[i];
      st.sang[i] = ts * ((e * 76) >> 8);
      st.scx[i] = st.sx0[i] + ts * ((e * 768) >> 8);
      st.scy[i] = st.sy0[i] + ((e * 512) >> 8);
      if (t >= TILT_STEPS) {
        st.svx[i] = ts * (60 + (rnd32() % 70));
        st.svy[i] = 0;
        st.som[i] = ts * (2 + (rnd32() >>> 30));
        st.ph[i] = FALL;
        st.pt[i] = 0;
      }
    } else if (ph === FALL) {
      st.pt[i]++;
      st.svy[i] += G;
      st.scx[i] += st.svx[i];
      st.scy[i] += st.svy[i];
      st.sang[i] += st.som[i];
      if (st.scx[i] < 1280 && st.svx[i] < 0) st.svx[i] = -st.svx[i];
      if (st.scx[i] > 14848 && st.svx[i] > 0) st.svx[i] = -st.svx[i];
      const sn = SIN[st.sang[i] & 1023], cs = SIN[(st.sang[i] + 256) & 1023];
      const aL = st.scw[i] >> 4;
      const rc = (((aL * (sn < 0 ? -sn : sn)) + ((st.sct[i] >> 1) + 1) * (cs < 0 ? -cs : cs)) >> 14) + 1;
      const gy = (st.pyr[i] + 2) << 8;
      if (st.scy[i] + (rc << 8) >= gy) {
        st.scy[i] = gy - (rc << 8);
        st.simp[i]++;
        if (st.simp[i] >= 2 || st.svy[i] < 500 || st.pt[i] > FALL_MAX) breakCap(st, i);
        else {
          st.svy[i] = -((st.svy[i] * 3) >> 3);
          st.svx[i] = (st.svx[i] * 3) >> 2;
          st.som[i] = st.som[i] >> 1;
        }
      } else if (st.pt[i] > FALL_MAX) breakCap(st, i);
    } else if (ph === STUMP) {
      st.pt[i]++;
      if (st.pt[i] % 10 === 0) {
        if (st.pH[i] > ROOT_H) {
          st.pH[i]--;
          st.dirty[i] = 1;
        } else {
          st.ph[i] = ROOT;
          st.pt[i] = 1200 + (rnd32() % 1200);
        }
      }
    } else if (ph === ROOT) {
      if (--st.pt[i] <= 0) {
        if (st.pt[i] % 10 === 0 && st.pH[i] > 0) {
          st.pH[i]--;
          st.dirty[i] = 1;
        }
        if (st.pH[i] <= 0) st.ph[i] = EMPTY;
      }
    }
  }
  // rocks: hop, roll, rest, then sink
  for (let r = 0; r < NR; r++) {
    const k = st.rk[r];
    if (!k) continue;
    if (k === 1 || k === 2) {
      st.rvy[r] += G;
      st.rx[r] += st.rvx[r];
      st.ry[r] += st.rvy[r];
      if (st.rx[r] < 1280 && st.rvx[r] < 0) st.rvx[r] = -st.rvx[r];
      if (st.rx[r] > 14848 && st.rvx[r] > 0) st.rvx[r] = -st.rvx[r];
      if (st.ry[r] + (st.rry[r] << 8) >= st.rgy[r]) {
        st.ry[r] = st.rgy[r] - (st.rry[r] << 8);
        st.rvx[r] = (st.rvx[r] * 7) >> 3;
        const vy = -(st.rvy[r] >> 2);
        if (vy > -90) {
          st.rvy[r] = 0;
          st.rk[r] = 2;
          st.rvx[r] = (st.rvx[r] * 15) >> 4;
          if ((st.rvx[r] < 0 ? -st.rvx[r] : st.rvx[r]) < 8) st.rk[r] = 3;
        } else st.rvy[r] = vy;
      }
    } else if (--st.rt[r] <= 0) {
      if (st.rt[r] % 40 === 0) {
        if (st.rry[r] > 1) {
          st.rry[r]--;
          st.rrx[r]--;
        } else st.rk[r] = 0;
      }
    }
  }
  // every 1.5 s: keep as many pillars standing as the knob says
  if (st.sim % 90 === 0) {
    let live = 0;
    for (let j = 0; j < NS; j++) if (st.ph[j] === GROW || st.ph[j] === STAND) live++;
    if (live < st.cnt) {
      for (let j = 0; j < NS; j++)
        if (st.ph[j] === EMPTY) {
          spawn(st, j, 1);
          break;
        }
    } else if (live > st.cnt) {
      let best = -1, bw = 0x7fffffff;
      for (let j = 0; j < NS; j++)
        if (st.ph[j] === STAND && st.pwn[j] < bw) {
          bw = st.pwn[j];
          best = j;
        }
      if (best >= 0) st.pwn[best] = CRIT;
    }
  }
}

function init(st) {
  st.inited = 1;
  buildMesas(st);
  buildStack(st);
  for (let k = 0; k < st.cnt; k++) spawn(st, k, 0);
}

// ---- one frame ----

// cloud shadow on the mesas, the second lattice alone, a pair of columns at a time: 0 to 43 percent off
function mesaCloud(st, x, y) {
  return 256 - ((CLT2[((x & 62) * 3 + y * 4 + (st.pC2 >>> 24)) & 255] * 110) >> 8);
}

function cloudAt(st, x, y) {
  const a = CLT1[(x * 4 + y * 3 + (st.pC1 >>> 24)) & 255];
  const b = CLT2[(x * 3 - y * 2 + (st.pC2 >>> 24)) & 255];
  return 256 - (((a * (96 + ((b * 160) >> 8))) >> 8) * st.cmax >> 8);
}

function frame(st) {
  const qi = st.qi;
  const aq = qi < 0 ? -qi : qi;
  let e = 3584 + (256 - aq) * 12 + ((SIN[st.pS1 >>> 22] * 1024) >> 14) + ((SIN[st.pS2 >>> 22] * 768) >> 14) + ((SIN[st.pS3 >>> 22] * 512) >> 14);
  e = e < 1280 ? 1280 : e > 8960 ? 8960 : e;
  st.kfull = 110 + ((((8960 - e) * 190) / 7680) | 0);
  st.kx = (st.kfull * (64 + ((aq * 192) >> 8))) >> 8;
  const m = (((8960 - e) * 256) / 7680) | 0;
  st.mix = m;
  const mm = 102 + ((m * 154) >> 8);
  st.dsg = qi < 0 ? 1 : -1;
  st.litLeft = cl(-qi * 3, -256, 256);
  st.sunX = 32 + ((qi * 27) >> 8);
  st.sunY = HZ - 8 - ((((e - 1280) * 44) / 7680) | 0);
  st.glowAmp = 110 + ((m * 130) >> 8);
  st.dustAmp = 40 + ((m * 60) >> 8);
  // the light's colour: white-ish high, apricot low
  st.lc[0] = 256;
  st.lc[1] = 246 - ((m * 26) >> 8);
  st.lc[2] = 232 - ((m * 48) >> 8);
  // shading across a shaft
  for (let p = 0; p < 64; p++) {
    const s = (RAMP[p] * st.litLeft) >> 8;
    st.fr[p] = ((200 + ((70 * s) >> 8)) * st.lc[0]) >> 8;
    st.fg[p] = ((190 + ((80 * s) >> 8)) * st.lc[1]) >> 8;
    st.fb[p] = ((204 + ((50 * s) >> 8)) * st.lc[2]) >> 8;
  }
  // rows of sky, mesas and ground for this sun
  for (let y = 0; y <= HZ; y++)
    for (let c = 0; c < 3; c++) st.skyR[y * 3 + c] = SKYB[y * 3 + c] + (((SKYA[y * 3 + c] - SKYB[y * 3 + c]) * mm) >> 8);
  for (let L = 0; L < 3; L++)
    for (let y = 40; y <= HZ; y++) {
      const bm = 256 + ((BM[((y * st.sq) >> 12) & 15] * 24) >> 4);
      for (let c = 0; c < 3; c++) {
        let v = (MES[L * 3 + c] * bm) >> 8;
        v += ((AIR[c] - v) * HAZE[L]) >> 8;
        st.mesR[(L * (HZ + 1) + y) * 3 + c] = v > 255 ? 255 : v;
      }
    }
  // the same beds show as benches on the ground, thicker toward the viewer
  const ga = Math.max(2, 14 - ((st.sq * 3) >> 8)); // thick beds stand out on the ground, fine ones would only shimmer
  for (let y = HZ; y < H; y++) {
    const gb = 256 + ((BM[(((st.sq * ((y - HZ) * 300 / (30 + y - HZ) | 0)) >> 12) + 5) & 15] * ga) >> 4);
    for (let c = 0; c < 3; c++) {
      const v = (((GRD[(y - HZ) * 3 + c] * st.lc[c]) >> 8) * gb) >> 8;
      st.grdR[(y - HZ) * 3 + c] = v > 255 ? 255 : v;
    }
  }
  // painter's order: far rows first
  for (let i = 0; i < NS; i++) st.order[i] = i;
  for (let a = 1; a < NS; a++) {
    const v = st.order[a];
    let b = a - 1;
    while (b >= 0 && st.pyr[st.order[b]] > st.pyr[v]) {
      st.order[b + 1] = st.order[b];
      b--;
    }
    st.order[b + 1] = v;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.u = Math.floor((cl(kv[0], -1, 1) + 1) * 128 + 0.5);
  st.sq = Math.floor(cl(kv[1], 1, 8) * 227.5);
  st.qi = Math.floor((cl(kv[2], 0, 2) - 1) * 256 + 0.5);
  const k4 = cl(kv[3], -1, 1);
  st.cnt = k4 < -0.62 ? 3 : k4 < -0.2 ? 4 : k4 < 0.22 ? 5 : k4 < 0.46 ? 6 : k4 < 0.66 ? 7 : k4 < 0.84 ? 8 : 9;
  st.gd = Math.floor((k4 + 1) * 128);
  if (!st.inited) init(st);

  const us = Math.round(dt * 1e6);
  st.pS1 = (st.pS1 + Math.imul(us, 20)) >>> 0;
  st.pS2 = (st.pS2 + Math.imul(us, 13)) >>> 0;
  st.pS3 = (st.pS3 + Math.imul(us, 7)) >>> 0;
  st.pC1 = (st.pC1 + Math.imul(us, 200)) >>> 0;
  st.pC2 = (st.pC2 + Math.imul(us, 124)) >>> 0;
  st.pD1 = (st.pD1 + Math.imul(us, 90)) >>> 0;
  st.pD2 = (st.pD2 + Math.imul(us, 55)) >>> 0;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    stepSim(st);
  }
  const rebuildAll = st.u !== st.uBuilt || st.sq !== st.sqBuilt;
  st.uBuilt = st.u;
  st.sqBuilt = st.sq;
  for (let i = 0; i < NS; i++)
    if (st.ph[i] !== EMPTY && (st.dirty[i] || rebuildAll)) {
      buildHW(st, i);
      st.dirty[i] = 0;
    }
  frame(st);
  st.ready = 1;
}

// the shadow of pillar i on the ground: its outline mapped along the sun's line, which runs a little toward the viewer
function shadowOf(st, i) {
  const Hh = st.pHe[i];
  if (Hh <= 0) return;
  const yr = st.pyr[i], x0 = st.px[i], base = i * MAXH, hw = st.hw, kx = st.kx, dsg = st.dsg, shade = st.shade, rd = st.rd;
  const ky = (kx * 40) >> 8;
  const lean = st.plean[i];
  let maxrd = 0;
  for (let z = 0; z < Hh; z++) {
    const r = (hw[base + z] * 7 + 128) >> 8;
    rd[z] = r;
    if (r > maxrd) maxrd = r;
  }
  // the foot sits in its own dark
  const fh = ((hw[base] + 8) >> 4) + 2;
  for (let y = yr - 1; y <= yr + 2; y++) {
    if (y < HZ || y >= H) continue;
    for (let x = x0 - fh; x <= x0 + fh; x++) if (x >= 0 && x < W && shade[(y - HZ) * W + x] < 1) shade[(y - HZ) * W + x] = 1;
  }
  const yb = yr - maxrd < HZ ? HZ : yr - maxrd;
  let ye = yr + ((Hh * ky) >> 8) + maxrd;
  if (ye > H - 1) ye = H - 1;
  for (let y = yb; y <= ye; y++) {
    const d0 = y - yr - maxrd;
    const zlo = d0 <= 0 ? 0 : ((d0 * 256) / ky) | 0;
    let zhi = (((y - yr + maxrd + 1) * 256) / ky | 0) + 1;
    if (zhi > Hh) zhi = Hh;
    const row = (y - HZ) * W;
    let za = -1;
    for (let z = zlo; z <= zhi; z++) {
      let ok = false;
      if (z < Hh) {
        const dd = y - yr - ((z * ky) >> 8);
        ok = (dd < 0 ? -dd : dd) <= rd[z];
      }
      if (ok && za < 0) za = z;
      else if (!ok && za >= 0) {
        const zb = z - 1;
        const ha = (hw[base + za] + 8) >> 4, hb = (hw[base + zb] + 8) >> 4;
        const offA = (za * kx) >> 8, offB = (zb * kx) >> 8;
        const xa = x0 + ((za * lean) >> 8), xb = x0 + ((zb * lean) >> 8);
        let lo, hi;
        if (dsg > 0) {
          lo = xa + offA - ha;
          hi = xb + offB + hb;
        } else {
          lo = xb - offB - hb;
          hi = xa - offA + ha;
        }
        const a = lo < 0 ? 0 : lo, b = hi > W - 1 ? W - 1 : hi;
        for (let x = a; x <= b; x++) shade[row + x] = 2;
        if (lo - 1 >= 0 && shade[row + lo - 1] < 1) shade[row + lo - 1] = 1;
        if (hi + 1 < W && shade[row + hi + 1] < 1) shade[row + hi + 1] = 1;
        za = -1;
      }
    }
  }
}

function drawRock(st, display, r) {
  const cx = (st.rx[r] + 128) >> 8, cy = (st.ry[r] + 128) >> 8;
  const rx = st.rrx[r], ry = st.rry[r];
  for (let dy = -ry; dy <= ry; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = -rx; dx <= rx; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= W) continue;
      if (dx * dx * ry * ry + dy * dy * rx * rx > rx * rx * ry * ry + ((rx * ry) >> 1)) continue;
      const boost = dy === -ry ? 300 : 256;
      const p = cl(32 + (((dx * 32) / (rx + 1)) | 0), 0, 63);
      display.setPixel(x, y, (((ROCKC[0] * boost) >> 8) * st.fr[p]) >> 8, (((ROCKC[1] * boost) >> 8) * st.fg[p]) >> 8, (((ROCKC[2] * boost) >> 8) * st.fb[p]) >> 8);
    }
  }
}

function drawCap(st, display, i) {
  const a = st.scw[i];
  const tc = st.sct[i];
  const cx = (st.scx[i] + 128) >> 8, cy = (st.scy[i] + 128) >> 8;
  const ang = st.sang[i] & 1023;
  const sn = SIN[ang], cs = SIN[(ang + 256) & 1023];
  const ext = (a >> 4) + 2 + tc;
  for (let y = cy - ext; y <= cy + ext; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = cx - ext; x <= cx + ext; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x - cx, dy = y - cy;
      const uu = (dx * cs + dy * sn) >> 14;
      const vv = (dy * cs - dx * sn) >> 14;
      const av = vv < 0 ? -vv : vv;
      if (2 * av >= tc) continue;
      const idx = ((2 * av * 32) / tc) | 0;
      const au = uu < 0 ? -uu : uu;
      if ((au << 12) > a * SUP[idx] + 2048) continue;
      const ti = vv + ((tc - 1) >> 1);
      const boost = ti === 0 ? 380 : ti === 1 ? 300 : ti === tc - 1 ? 200 : 256;
      const p = cl(32 + (((uu * 32) / ((a >> 4) + 1)) | 0), 0, 63);
      display.setPixel(x, y, (((CAPC[0] * boost) >> 8) * st.fr[p]) >> 8, (((CAPC[1] * boost) >> 8) * st.fg[p]) >> 8, (((CAPC[2] * boost) >> 8) * st.fb[p]) >> 8);
    }
  }
}

function drawPillar(st, display, i) {
  const yr = st.pyr[i], x0 = st.px[i], Hh = st.pHe[i], base = i * MAXH, hw = st.hw;
  const zt = st.pzt[i], tc = st.pct[i], capped = st.pcap[i];
  const sc = st.psc[i];
  const sqi = ((st.sq * 256) / sc) | 0;
  const poff = st.poff[i];
  // the far rank is seen through more air
  const hz = sc >= 185 ? 0 : ((185 - sc) * 3) + 14;
  // how far under the cap the overhang shades the neck
  let sb = 0;
  if (capped) sb = ((((st.pcw[i] - (st.pwn[i] >> 12)) * 16) / st.kfull) | 0) + 1;
  for (let z = 0; z < Hh; z++) {
    const y = yr - z;
    if (y < 0) break;
    if (y >= H) continue;
    const hh = (hw[base + z] + 8) >> 4;
    const xc = x0 + ((z * st.plean[i]) >> 8);
    const xl = xc - hh;
    let r, g, b;
    if (capped && z >= zt) {
      const zc = z - zt;
      const boost = zc === tc - 1 ? 380 : zc === tc - 2 ? 300 : zc === 0 ? 200 : 256;
      r = (CAPC[0] * boost) >> 8;
      g = (CAPC[1] * boost) >> 8;
      b = (CAPC[2] * boost) >> 8;
    } else {
      const bc = (130 - y) * sqi + poff;
      const k = ((bc >> 12) & 31) * 3;
      let f = 256;
      if (sqi < 1024 && z > 2) {
        const fr = bc & 4095;
        if (fr >= 4096 - sqi) f = 316;
        else if (fr < sqi) f = 196;
      }
      if (capped && zt - z <= sb) f = (f * 150) >> 8;
      if (z < 2) f = (f * 200) >> 8;
      r = (st.stack[k] * f) >> 8;
      g = (st.stack[k + 1] * f) >> 8;
      b = (st.stack[k + 2] * f) >> 8;
    }
    const cm = 256 - (((256 - cloudAt(st, x0, y)) * 160) >> 8); // a shaft takes a cloud's shade more lightly than the ground does
    r = (r * cm) >> 8;
    g = (g * cm) >> 8;
    b = (b * cm) >> 8;
    const inv = INVW[2 * hh + 1];
    for (let x = xl; x <= xc + hh; x++) {
      if (x < 0 || x >= W) continue;
      const p = ((x - xl) * inv) >> 10;
      let R = (r * st.fr[p]) >> 8, G2 = (g * st.fg[p]) >> 8, B = (b * st.fb[p]) >> 8;
      R = R > 255 ? 255 : R;
      G2 = G2 > 255 ? 255 : G2;
      B = B > 255 ? 255 : B;
      if (hz) {
        R += ((AIR[0] - R) * hz) >> 8;
        G2 += ((AIR[1] - G2) * hz) >> 8;
        B += ((AIR[2] - B) * hz) >> 8;
      }
      display.setPixel(x, y, R, G2, B);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const shade = st.shade;
  shade.fill(0);
  for (let i = 0; i < NS; i++) if (st.ph[i] !== EMPTY) shadowOf(st, i);

  const sunX = st.sunX, sunY = st.sunY, dsg = st.dsg;
  const gAmp = st.glowAmp, dAmp = st.dustAmp;
  const dA = st.pD1 >>> 24, dB = st.pD2 >>> 24;
  const tm = 1 + ((st.u * 5) >> 8); // the mesas' own caprock, 1 to 6 rows
  for (let y = 0; y < H; y++) {
    const ground = y >= HZ;
    // gullies modify the ground's light along their path
    if (ground) {
      const rm = st.rowMod;
      for (let x = 0; x < W; x++) rm[x] = 256;
      const core = 212 - ((st.gd * 100) >> 8);
      const edge = 256 - ((256 - core) >> 1);
      for (let i = 0; i < NS; i++) {
        if (st.ph[i] === EMPTY || st.pyr[i] > y) continue;
        const dy = y - st.pyr[i];
        const cx = st.px[i] + st.pgx[i] + ((SIN[(dy * st.pgf[i] + st.pgp[i]) & 1023] * st.pga[i]) >> 17) + ((SIN[(dy * 11 + st.pgp[i] * 3) & 1023] * 3) >> 14);
        const gw = 2 + ((dy * 24) >> 8);
        for (let dx = -gw; dx <= gw; dx++) {
          const x = cx + dx;
          if (x >= 0 && x < W) rm[x] = dx === -gw || dx === gw ? edge : core;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      let r, g, b;
      if (ground) {
        const k = (y - HZ) * 3;
        const sv = shade[(y - HZ) * W + x];
        const m = (cloudAt(st, x, y) * st.rowMod[x]) >> 8;
        r = (((st.grdR[k] * m) >> 8) * SMR[sv]) >> 8;
        g = (((st.grdR[k + 1] * m) >> 8) * SMG[sv]) >> 8;
        b = (((st.grdR[k + 2] * m) >> 8) * SMB[sv]) >> 8;
      } else {
        const t2 = st.top[2 * W + x], t1 = st.top[W + x], t0 = st.top[x];
        if (y >= t2) {
          const k = (2 * (HZ + 1) + y) * 3, f = ((y - t2 < tm ? 150 : 256) * mesaCloud(st, x, y)) >> 8;
          r = (st.mesR[k] * f) >> 8; g = (st.mesR[k + 1] * f) >> 8; b = (st.mesR[k + 2] * f) >> 8;
        } else if (y >= t1) {
          const k = ((HZ + 1) + y) * 3, f = ((y - t1 < tm ? 150 : 256) * mesaCloud(st, x, y)) >> 8;
          r = (st.mesR[k] * f) >> 8; g = (st.mesR[k + 1] * f) >> 8; b = (st.mesR[k + 2] * f) >> 8;
        } else if (y >= t0) {
          const k = y * 3, f = ((y - t0 < tm ? 150 : 256) * mesaCloud(st, x, y)) >> 8;
          r = (st.mesR[k] * f) >> 8; g = (st.mesR[k + 1] * f) >> 8; b = (st.mesR[k + 2] * f) >> 8;
        } else {
          const k = y * 3;
          r = st.skyR[k]; g = st.skyR[k + 1]; b = st.skyR[k + 2];
          // high cloud lit from below, drifting
          const ci = (CIRA[(y * 5 + ((SIN[(x * 11 + (dA << 2)) & 1023] * 14) >> 14) - (dB << 1)) & 255] * CIRB[(x * 3 + (dA << 1)) & 255]) >> 8;
          if (ci) {
            const cc = (ci * CIRAMP[y] * 5) >> 10;
            r += (cc * 255) >> 8; g += (cc * 170) >> 8; b += (cc * 140) >> 8;
          }
          const dx = x - sunX, dy = y - sunY;
          const r2 = dx * dx + dy * dy;
          if (r2 <= 20) {
            r = 255; g = 244; b = 200;
          } else if (r2 < 512) {
            const gl = (GLOW[r2 >> 3] * gAmp) >> 8;
            r += (gl * 255) >> 8; g += (gl * 180) >> 8; b += (gl * 100) >> 8;
          }
        }
      }
      // dust in the light, drifting along the rays
      const ray = RAYT[((y * 5 - dsg * x * 3) >> 2) & 255];
      if (ray) {
        const d = (ray * FLOWT[((dsg * x * 5 + y * 3 - (dA << 1)) >> 2) & 255]) >> 8;
        const dd = (d * dAmp) >> 8;
        r += (dd * 255) >> 8; g += (dd * 190) >> 8; b += (dd * 110) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  // pillars, far to near, with the rocks lying at their feet
  st.drawn.fill(0);
  for (let n = 0; n < NS; n++) {
    const i = st.order[n];
    if (st.ph[i] === EMPTY) continue;
    for (let r = 0; r < NR; r++)
      if (st.rk[r] && !st.drawn[r] && st.rgy[r] <= (st.pyr[i] << 8)) {
        drawRock(st, display, r);
        st.drawn[r] = 1;
      }
    drawPillar(st, display, i);
  }
  for (let r = 0; r < NR; r++) if (st.rk[r] && !st.drawn[r]) drawRock(st, display, r);
  for (let i = 0; i < NS; i++) if (st.ph[i] === TILT || st.ph[i] === FALL) drawCap(st, display, i);
}
