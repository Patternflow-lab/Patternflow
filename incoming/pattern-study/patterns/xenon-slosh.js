// ===== Patternflow pattern =====
// Title:   Xenon Slosh
// Family:  reactorcore
// Idea:    A reactor core seen from above, eight by sixteen fuel assemblies glowing blue-white with the neutron flux, in which iodine decays into xenon where the flux burns hottest, so the poisoned hot spot gives way to the cooler half and the power sloshes back and forth across the lattice, pinned or broken up by the dark control rods.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: xenon spatial oscillations in a large reactor core (Randall and St. John, 1958, year from memory); the lattice model and the drawing original, pattern round 351
// Round:   351
// ===============================
// @matrix 64x128
// @knobs Rods=-1..5, Poison=0..4, Reach=-1..1, Tilt=0..1
//
// Knob 1: Rods. Which control rods are in, as a bank number from -1 to 5, rounded. At -1 there are none and the flux runs free; the opening, 0, is four rods on the long edges; 1 adds a rod to each side of the core (12), 2 closes the ring of every second assembly round the edge (22), 3 adds a second ring (36), 4 a third (50) and 5 is a checker, every second assembly in the lattice (64). A rod is a dark square with a thin amber rim and a cross-hatch inside; a bank change slides the rods in or out over 1.2 s, and the flux has to find its way round them.
// Knob 2: Poison. How hard xenon-135 works against the flux, 0 to 4, opening at 2. At 0 there is no feedback and the core sits as one steady hill of light. From about 1.4 the hill starts to rock; at the opening it sloshes end to end in about 30 s; at 4 the swings run to a single hot spot of up to seven times the mean flux that jumps about, leaving dead dark patches behind it.
// Knob 3: Reach. How far a neutron carries from one assembly to the next, the diffusion length, -1 to 1, opening at 0. At -1 it is a sixteenth of what it is at 1, and every assembly lives on its own, so the lattice breaks into independent hot cells that take over from one another; at 0 a few assemblies glow together; at 1 the whole core is one smooth hill.
// Knob 4: Tilt. The direction the core is lopsided, as an angle round the full circle, 0 to 1, opening at 0.06 (22 degrees below the right-hand side). The fuel is richer on that side, and the core starts with its power piled up there, so the slosh starts toward it and runs along that axis. The direction wanders by up to 50 degrees on clocks of 53 and 130 s.
//
// The picture. Each assembly is an 8 by 8 LED tile with a dim line round it, so the lattice reads as 8 across and 16 down. The flux is a field on the 128 assemblies, drawn smoothly: each LED takes a blend of the four assemblies nearest it, and the hottest assemblies spill a little light into their neighbours. Black, deep blue, cyan, then blue-white where the flux is highest; a cold assembly never goes fully black, because a core still glows from its decay heat.
//
// The model. Three numbers per assembly: flux, iodine-135 and xenon-135. Iodine follows the flux and decays into xenon (rates 0.23 and 0.18 a second, a real core's about three thousand times speeded up); xenon is also made directly (8%) and burned up by the flux (1.1 a second a unit of flux). Each assembly's reactivity is its enrichment tilt, minus its rod, minus Poison times its xenon above the steady value, minus a fuel temperature term; the flux grows where reactivity is high and spreads to its four neighbours, and the whole is held to a fixed total power, with the edge assemblies leaking. Rods twitch at random (two at a time, in or out by up to three quarters for 1.6 to 4 s every 2.4 to 8 s), the tilt direction and size, the xenon yield and the neutron source drift on clocks of 53, 130, 79, 61, 97 and 172 s, and the core never settles.
//
// The state is 128 cells, run at 25 steps a second; the opening runs 500 steps (20 s of core time) at the knob values before the first frame so every knob shows at once. Every number is an integer: the draws are 32-bit (128 for the opening noise, 2 for the first twitch waits, then 3 for each twitch), the clocks count microseconds, and the device twin, xenon-slosh.h, draws the same frames.

const W = 64;
const H = 128;
const NX = 8;
const NY = 16;
const N = NX * NY;
const TICK_US = 40000;
const PRE_TICKS = 500;
const MAX_TICKS = 10;
const SUM0 = N * 65536;
const P_AMP1 = 60; // power wander, of 256
const P_AMP2 = 40;
const PHI_MAX = 491520; // 7.5 times the mean flux
const PHI_MIN = 66;
const Y_MAX = 327680; // 5 times the steady xenon

// rates a step, Q16 (a step is 0.04 s of panel time)
const A_IOD = 612; // iodine decay, 0.233 a second
const A_XEN = 459; // xenon decay, 0.175 a second
const A_BURN = 2937; // xenon burnt by the flux, 1.12 a second a unit of flux
const C_FEED = 3143; // xenon made from iodine, scaled so the steady state is 1.0
const EPS = 5243; // xenon made directly, 0.08 of the iodine
const BETA = 367; // fuel temperature, flux against itself
const ROD_H = 14680; // a rod's worth at full insertion
const KAP_UNIT = 1248; // one unit of Poison
const TILT_H = 700; // enrichment tilt, mean
const S_H = 73; // neutron source
const ROD_STEP = 8; // rod travel a step, of 255
const FL_KICK = 2; // shimmer, a kick a step

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// sine in Q14, 1024 steps a turn (Bhaskara's rational formula, integers only)
const SIN = new Int16Array(1024);
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}

// piecewise-linear table through (index, r, g, b) points, integer steps toward zero
function ramp(points, n, ch) {
  const out = new Uint8Array(n * ch);
  for (let s = 0; s + 1 < points.length; s++) {
    const p = points[s], q = points[s + 1];
    for (let i = p[0]; i <= q[0]; i++)
      for (let c = 0; c < ch; c++) out[i * ch + c] = p[1 + c] + (((q[1 + c] - p[1 + c]) * (i - p[0])) / (q[0] - p[0]) | 0);
  }
  return out;
}
// flux, in 1/32 of the mean, to the brightness of an assembly
const TONE = ramp([[0, 26], [2, 40], [6, 62], [16, 104], [32, 146], [56, 184], [90, 214], [130, 238], [190, 252], [255, 255]], 256, 1);
// brightness to colour
const PAL = ramp(
  [[0, 0, 0, 0], [10, 0, 2, 16], [26, 0, 12, 64], [40, 0, 22, 100], [60, 0, 44, 150], [92, 0, 92, 215], [138, 0, 166, 252], [186, 30, 216, 255], [224, 150, 242, 255], [255, 235, 250, 255]],
  256,
  3,
);
const PR = new Uint8Array(256), PG = new Uint8Array(256), PB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  PR[i] = PAL[i * 3];
  PG[i] = PAL[i * 3 + 1];
  PB[i] = PAL[i * 3 + 2];
}
const AMB = [224, 128, 8];
const HATCH = 30;

// weight of the neighbouring assembly across an LED's tile, Q8: |distance from the tile centre| / 8
const HW = [112, 80, 48, 16, 16, 48, 80, 112];
// the line round each tile: the two outer LEDs let a fifth of the light through
const EDGE = [52, 256, 256, 256, 256, 256, 256, 52];
const MASK = new Int16Array(64);
// what each LED of a tile is when a rod stands in it: 0 as the field, 1 the amber rim, 2 and 3 the hatching
const CLS = new Uint8Array(64);
for (let ly = 0; ly < 8; ly++)
  for (let lx = 0; lx < 8; lx++) {
    MASK[ly * 8 + lx] = (EDGE[lx] * EDGE[ly]) >> 8;
    const edge = lx === 0 || lx === 7 || ly === 0 || ly === 7;
    const rim = lx === 1 || lx === 6 || ly === 1 || ly === 6;
    CLS[ly * 8 + lx] = edge ? 0 : rim ? 1 : (lx - ly + 6) % 3 === 0 ? 2 : 3;
  }

// the bank a rod first goes in at, on 8 by 16 assemblies; '.' is none, and the pattern turns through half a turn
const BANKS = [
  "2.1.1.2.", ".3.3.3.1", "1.4.4.3.", ".3.5.4.2", "0.4.5.3.", ".3.5.4.0", "2.5.5.4.", ".4.5.5.2",
  "2.5.5.4.", ".4.5.5.2", "0.4.5.3.", ".3.5.4.0", "2.4.5.3.", ".3.4.4.1", "1.3.3.3.", ".2.1.1.2",
];
const BANK = new Int8Array(N);
for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) BANK[y * NX + x] = BANKS[y][x] === "." ? 99 : BANKS[y][x].charCodeAt(0) - 48;

// position across the core, Q8, -256..256
const PXQ = new Int16Array(NX);
const PYQ = new Int16Array(NY);
for (let i = 0; i < NX; i++) PXQ[i] = Math.trunc(((2 * i - 7) * 256) / 7);
for (let i = 0; i < NY; i++) PYQ[i] = Math.trunc(((2 * i - 15) * 256) / 15);

// the diffusion a step, Q16, in 128 steps of the knob: 40 at -1, 450 at 0 and 10500 at 1, 3.9% a step then 5.1%
const DT = new Int32Array(129);
DT[0] = 40;
for (let i = 1; i < 129; i++) DT[i] = (DT[i - 1] * (i <= 64 ? 68068 : 68843) + 32768) >> 16;

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false,
    phi: new Int32Array(N), iod: new Int32Array(N), xen: new Int32Array(N), g: new Int32Array(N),
    fl: new Int16Array(N),
    ins: new Int16Array(N), base: new Uint8Array(N), ov: new Int16Array(N).fill(-1),
    tCell: new Int16Array(2), tHold: new Int16Array(2), tWait: new Int16Array(2),
    TX: new Int32Array(NX), TY: new Int32Array(NY),
    v: new Int16Array(N), hot: new Int16Array(N), h1: new Uint8Array(NY * W),
    lvl: -99, kap: 0, dh: 0, a0: 0, acc: 0,
    c7: 0x6a09e667, c8: 0xbb67ae85,
    c1: 0x2545f491, c2: 0x4f6cdd1d, c3: 0x1b873593, c4: 0x7f4a7c15, c5: 0x3c6ef372, c6: 0x9e3779b9,
  };
}

function setBank(st, lvl) {
  st.lvl = lvl;
  for (let i = 0; i < N; i++) st.base[i] = BANK[i] <= lvl ? 255 : 0;
}

// one step of the core, 0.04 s
function tick(st) {
  const phi = st.phi, iod = st.iod, xen = st.xen, ins = st.ins, g = st.g;
  st.c1 = (st.c1 + 81 * TICK_US) >>> 0;
  st.c2 = (st.c2 + 33 * TICK_US) >>> 0;
  st.c3 = (st.c3 + 54 * TICK_US) >>> 0;
  st.c4 = (st.c4 + 70 * TICK_US) >>> 0;
  st.c5 = (st.c5 + 44 * TICK_US) >>> 0;
  st.c6 = (st.c6 + 25 * TICK_US) >>> 0;
  st.c7 = (st.c7 + 38 * TICK_US) >>> 0;
  st.c8 = (st.c8 + 17 * TICK_US) >>> 0;
  // the power the core is held to wanders, a load-following plant
  const sum0 = N * (65536 + ((((P_AMP1 * SIN[st.c7 >>> 22]) >> 14) + ((P_AMP2 * SIN[st.c8 >>> 22]) >> 14)) * 256));

  // the lopsided core: its direction wanders, its size breathes
  const ang = (st.a0 + ((85 * SIN[st.c1 >>> 22]) >> 14) + ((60 * SIN[st.c2 >>> 22]) >> 14)) & 1023;
  const cs = SIN[(ang + 256) & 1023], sn = SIN[ang];
  const amp = TILT_H + ((250 * SIN[st.c3 >>> 22]) >> 14);
  for (let i = 0; i < NX; i++) st.TX[i] = ((((PXQ[i] * cs) >> 8) * amp) >> 14);
  for (let i = 0; i < NY; i++) st.TY[i] = ((((PYQ[i] * sn) >> 8) * amp) >> 14);
  // the xenon yield and the source drift
  const kap = (st.kap * (256 + ((30 * SIN[st.c4 >>> 22]) >> 14) + ((22 * SIN[st.c5 >>> 22]) >> 14))) >> 8;
  const src = (S_H * (256 + ((128 * SIN[st.c6 >>> 22]) >> 14))) >> 8;
  const dh = st.dh;

  // shimmer: every assembly's light flickers a little on its own, a slow random walk
  for (let k = 0; k < N / 4; k++) {
    const a = rnd32();
    for (let j = 0; j < 4; j++) {
      const i = k * 4 + j;
      const b = (a >>> (24 - 8 * j)) & 255;
      st.fl[i] += ((b - 128) * FL_KICK) - ((st.fl[i] + 32) >> 6);
    }
  }

  // flux: growth where reactivity is high, diffusion to the four neighbours, edge assemblies leaking
  let sumG = 0, sumP = 0;
  for (let cy = 0; cy < NY; cy++) {
    const ty = st.TY[cy];
    for (let cx = 0; cx < NX; cx++) {
      const i = cy * NX + cx, p = phi[i];
      let nb = 0;
      if (cx > 0) nb += phi[i - 1];
      if (cx < NX - 1) nb += phi[i + 1];
      if (cy > 0) nb += phi[i - NX];
      if (cy < NY - 1) nb += phi[i + NX];
      let rho = st.TX[cx] + ty - ((ROD_H * ins[i]) >> 8) - ((kap * ((xen[i] - 65536) >> 2)) >> 14) - ((BETA * (p - 65536)) >> 16);
      rho = clampi(rho, -32767, 32767);
      const gi = (((p >> 4) * rho) >> 12) + ((((nb - 4 * p) >> 5) * dh) >> 11) + src;
      g[i] = gi;
      sumG += gi;
      sumP += p;
    }
  }
  // hold the total power: take the mean growth off every assembly
  let lam = Math.trunc(((sumG + ((sumP - sum0) >> 3)) * 65536) / sumP);
  lam = clampi(lam, -32767, 32767);

  for (let i = 0; i < N; i++) {
    const p = clampi(phi[i] + g[i] - (((phi[i] >> 4) * lam) >> 12), PHI_MIN, PHI_MAX);
    phi[i] = p;
    // iodine follows the flux
    const I = iod[i] + (((p - iod[i]) * A_IOD + 32768) >> 16);
    iod[i] = I < 0 ? 0 : I;
    // xenon: made from iodine and directly, decays, and is burnt by the flux
    const feed = I + (((p >> 4) * EPS) >> 12);
    const x = xen[i];
    const burn = ((p >> 4) * (x >> 4)) >> 8;
    xen[i] = clampi(x + ((feed * C_FEED + 32768) >> 16) - ((x * A_XEN + 32768) >> 16) - ((((burn >> 4) * A_BURN) + 2048) >> 12), 0, Y_MAX);
  }

  // rods: travel toward where they are told to stand
  for (let i = 0; i < N; i++) {
    const tg = st.ov[i] >= 0 ? st.ov[i] : st.base[i];
    const d = tg - ins[i];
    ins[i] += d > ROD_STEP ? ROD_STEP : d < -ROD_STEP ? -ROD_STEP : d;
  }
  // twitches: two at a time, each a rod pushed in or pulled out for a while
  for (let s = 0; s < 2; s++) {
    if (st.tHold[s] > 0) {
      if (--st.tHold[s] === 0) st.ov[st.tCell[s]] = -1;
    } else if (--st.tWait[s] <= 0) {
      const a = rnd32();
      const b = rnd32();
      const c = rnd32();
      const cell = a >>> 25;
      st.tCell[s] = cell;
      st.tHold[s] = 40 + ((((b >>> 16) * 60) >>> 16));
      st.tWait[s] = 60 + ((((c >>> 16) * 140) >>> 16));
      if (st.lvl >= 0) st.ov[cell] = st.base[cell] ? 70 : 150;
    }
  }
}

function open(st) {
  // power piled up on the tilted side, the cells shaken a little
  const ang = st.a0 & 1023;
  const cs = SIN[(ang + 256) & 1023], sn = SIN[ang];
  for (let cy = 0; cy < NY; cy++)
    for (let cx = 0; cx < NX; cx++) {
      const i = cy * NX + cx;
      const proj = (PXQ[cx] * cs + PYQ[cy] * sn) >> 8;
      const a = rnd32();
      st.phi[i] = 65536 + ((proj * 22938) >> 14) + (((a >>> 24) - 128) * 51);
      st.iod[i] = st.phi[i];
      st.xen[i] = 65536 + ((((a >>> 8) & 255) - 128) * 51);
      st.ins[i] = st.base[i];
    }
  for (let s = 0; s < 2; s++) st.tWait[s] = 25 + (((rnd32() >>> 16) * 100) >>> 16);
  for (let t = 0; t < PRE_TICKS; t++) tick(st);
  st.ready = true;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const lvl = Math.floor(clampi(kv[0], -1, 5) + 0.5);
  st.kap = Math.floor(clampi(kv[1], 0, 4) * KAP_UNIT);
  st.dh = DT[Math.floor((clampi(kv[2], -1, 1) + 1) * 64 + 0.5)];
  st.a0 = Math.floor(clampi(kv[3], 0, 1) * 1024) & 1023;
  if (lvl !== st.lvl) setBank(st, lvl);
  if (!st.ready) open(st);

  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= TICK_US && n < MAX_TICKS) {
    st.acc -= TICK_US;
    tick(st);
    n++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const phi = st.phi, v = st.v, hot = st.hot, h1 = st.h1, ins = st.ins;

  // the brightness of each assembly, and the spill from the hottest into their neighbours
  for (let i = 0; i < N; i++) {
    const k = phi[i] >> 11;
    const t = TONE[k > 255 ? 255 : k];
    v[i] = clampi((t * (256 + (st.fl[i] >> 4))) >> 8, 0, 255);
    hot[i] = v[i] > 190 ? v[i] - 190 : 0;
  }
  for (let cy = 0; cy < NY; cy++)
    for (let cx = 0; cx < NX; cx++) {
      const i = cy * NX + cx;
      let s = 0;
      if (cx > 0) s += hot[i - 1];
      if (cx < NX - 1) s += hot[i + 1];
      if (cy > 0) s += hot[i - NX];
      if (cy < NY - 1) s += hot[i + NX];
      const t = v[i] + (s >> 2);
      v[i] = t > 255 ? 255 : t;
    }
  // across: each LED between its assembly and the nearer neighbour on that side
  for (let r = 0; r < NY; r++)
    for (let x = 0; x < W; x++) {
      const cx = x >> 3, lx = x & 7;
      const a = v[r * NX + cx];
      const nx = lx < 4 ? (cx > 0 ? cx - 1 : cx) : cx < NX - 1 ? cx + 1 : cx;
      h1[r * W + x] = a + (((v[r * NX + nx] - a) * HW[lx]) >> 8);
    }

  for (let y = 0; y < H; y++) {
    const cy = y >> 3, ly = y & 7;
    const wv = HW[ly];
    const ry = ly < 4 ? (cy > 0 ? cy - 1 : cy) : cy < NY - 1 ? cy + 1 : cy;
    const ra = cy * W, rb = ry * W, mr = ly * 8;
    for (let cx = 0; cx < NX; cx++) {
      const q = ins[cy * NX + cx];
      for (let lx = 0; lx < 8; lx++) {
        const x = cx * 8 + lx;
        const a = h1[ra + x];
        const f = ((a + (((h1[rb + x] - a) * wv) >> 8)) * MASK[mr + lx]) >> 8;
        const c = q === 0 ? 0 : CLS[mr + lx];
        if (c === 0) {
          display.setPixel(x, y, PR[f], PG[f], PB[f]);
        } else if (c === 1) {
          const m = q < 96 ? 0 : 150 + (((q - 96) * 105) / 159 | 0);
          display.setPixel(x, y, (AMB[0] * m) >> 8, (AMB[1] * m) >> 8, (AMB[2] * m) >> 8);
        } else {
          const e = ((f * (255 - q)) >> 8) + (c === 2 ? (HATCH * q) >> 8 : 0);
          display.setPixel(x, y, PR[e], PG[e], PB[e]);
        }
      }
    }
  }
}
