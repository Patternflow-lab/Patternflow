// ===== Patternflow pattern =====
// Title:   Nishikigoi
// Family:  koipond
// Idea:    Koi glide in a green pond seen from above and the water keeps them half hidden, so a fish deep down is a dull shape the colour of the water and only becomes white, red, black and gold with a sharp edge as it rises, and wherever one breaks the surface to sip or to take food the rings it sends out bend the fish and the stones beneath them as they pass.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 564; the coloured carp (nishikigoi) of garden ponds, kohaku, tancho, showa, sanke, asagi and ogon, and the way pond water takes colour and edge from what lies deeper in it
// Round:   564
// ===============================
// @matrix 64x128
// @knobs Follow=-1..1, Koi=0..4, Feed=-1..1, Murk=-1..1
//
// Knob 1: Follow. How much each fish follows another. At -1 every fish keeps to itself and gives the others a wide berth; at the opening a fish falls in behind the one ahead for a while and peels off again; at 1 every fish falls in behind another and they swim round the pond close together, in one bunch or one line.
// Knob 2: Koi. How many fish: one, three, five, seven or ten. New fish swim in from the edge and fish that are no longer wanted swim out of it.
// Knob 3: Feed. How hungry the pond is. At -1 no food comes, the fish keep deep and come up to sip only now and then; at the opening a handful lands every twenty seconds or so, the fish cruise at middle depths and the ones nearby rise to it; at 1 handfuls land every few seconds and the fish stay just under the surface, crowding and boiling at it in rings.
// Knob 4: Murk. How clear the water is. At -1 it is clear down to the pebble bed and every fish throws a soft shadow on the stones; at the opening it is green and a fish sinking past halfway fades into it; at 1 it is thick jade and a fish is only there at all when it comes up close under the surface.
//
// The picture. A garden pond seen from straight above, lit from the upper left. A fish is a chain of sixteen discs that follows its head, wider at the shoulder and narrow at the tail, with its two pectoral fins and a tail fan, beating its tail in a wave that runs back along the body. Each fish carries its own pattern of patches on the back and flanks, its back is lit and its flanks fall away into shade, and it takes the water's colour and loses its edge by how deep it swims. The bottom is a bed of pebbles with dark gaps between them, deep in the middle and shallow at the banks, and the water hides it by its depth. Clouds drift over and their shade slides slowly across the water. The surface is a sheet of ripples that bends what is under it and flashes where it tilts toward the sky. Food pellets float on top until they are eaten or soak through.
//
// The motion. Each fish cruises at its own pace, wanders on two slow swings of its own, keeps off the bank and off other fish, and rises and sinks between depths it picks every few seconds. When a handful of food lands the fish near it turn and rise to it and every pellet they take leaves a ring. Now and then a fish comes up to sip at the surface. Every minute or two something startles the pond and every fish bolts away and dives, slapping the surface with its tail if it was near it. Every few minutes a shower of rain pocks the surface for half a minute. It opens ten seconds into the pond's life, with the fish spread at mixed depths, and the first handful lands at four seconds.
//
// The device twin, nishikigoi.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const CW = 32, CH = 64, NC = CW * CH; // the surface is 32 x 64 cells of 2 x 2 LEDs
const TICK = 33333; // 30 ticks a second
const WARM = 300; // ticks run before the first frame
const NF = 10; // fish slots
const SEG = 16; // discs down a fish
const NP = 40; // food pellet slots
const SCR = 48; // the scratch box a fish is drawn into
const KOI = [1, 3, 5, 7, 10];
// the variety in each slot: kohaku, ogon, showa, tancho, asagi, sanke, benigoi, ...
const VORD = [0, 3, 2, 1, 4, 6, 5, 0, 3, 2];
// half-width down the body in 256ths of the length, head to tail
const PROF = [20, 26, 29, 31, 31, 30, 29, 27, 24, 21, 18, 15, 13, 11, 10, 9];
// how far each disc swings with the tail beat, in 256ths
const AMP = [0, 0, 0, 6, 12, 20, 30, 42, 56, 72, 90, 110, 132, 156, 182, 210];
// light falling off from the lit back to the flank, by lateral bin
const SHD = [256, 252, 240, 222, 198, 170, 138, 108];
// colours by variety: base, patch, third, fins
const PALS = [
  [[250, 246, 238], [232, 42, 22], [250, 246, 238], [236, 234, 226]], // kohaku
  [[250, 246, 238], [232, 42, 22], [250, 246, 238], [236, 234, 226]], // tancho
  [[244, 240, 232], [226, 44, 24], [26, 24, 28], [84, 80, 80]], // showa
  [[255, 196, 52], [255, 226, 128], [255, 196, 52], [255, 206, 90]], // ogon
  [[96, 134, 170], [234, 96, 44], [52, 74, 104], [214, 110, 60]], // asagi
  [[246, 92, 26], [252, 120, 40], [246, 92, 26], [250, 120, 56]], // benigoi
  [[250, 246, 238], [232, 42, 22], [26, 24, 28], [236, 234, 226]], // sanke
];
// the clouds' shade is a lattice of 8 x 12 values, 12 cells apart, that wraps and drifts over the pond
const LW = 8, LH = 12, LS = 12;
const CXW = LW * LS * 256, CYW = LH * LS * 256; // one wrap, in 256ths of a cell
// smoothstep in 256ths
const SS = new Int32Array(257);
for (let f = 0; f <= 256; f++) SS[f] = (f * f * (768 - 2 * f)) >> 16;
// pebble colours
const PEB = [[118, 112, 104], [140, 126, 98], [92, 96, 102], [150, 140, 128], [124, 98, 78], [104, 108, 96]];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// atan over the first octant by ratio small / large in Q8, in 4096ths of a turn
const AT = new Int32Array(257);
for (let r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
// the angle of (dx, dy) in 4096ths of a turn, 0 along +x and growing toward +y
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? AT[idiv(ay * 256, ax)] : 1024 - AT[idiv(ax * 256, ay)];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
// what a tilt toward the sky adds to each channel, by its brightness
const GLR = new Int32Array(256), GLG = new Int32Array(256), GLB = new Int32Array(256);
for (let sp = 0; sp < 256; sp++) {
  const gl = (sp * sp) >> 8;
  GLR[sp] = 4 + ((gl * 220) >> 8);
  GLG[sp] = 7 + ((gl * 236) >> 8);
  GLB[sp] = 9 + ((gl * 240) >> 8);
}
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// a ripple's dent, centre, sides and corners
function drop(s, x, y, a) {
  const cx = x >> 9, cy = y >> 9;
  if (cx < 1 || cy < 1 || cx > CW - 2 || cy > CH - 2) return;
  const c = cy * CW + cx, A = s.WA;
  const h = a >> 1, q = a >> 2;
  A[c] = clampW(A[c] + a);
  A[c - 1] = clampW(A[c - 1] + h); A[c + 1] = clampW(A[c + 1] + h);
  A[c - CW] = clampW(A[c - CW] + h); A[c + CW] = clampW(A[c + CW] + h);
  A[c - CW - 1] = clampW(A[c - CW - 1] + q); A[c - CW + 1] = clampW(A[c - CW + 1] + q);
  A[c + CW - 1] = clampW(A[c + CW - 1] + q); A[c + CW + 1] = clampW(A[c + CW + 1] + q);
}
const clampW = (v) => (v < -16000 ? -16000 : v > 16000 ? 16000 : v);

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, lm: -999,
    // fish
    FX: new Int32Array(NF), FY: new Int32Array(NF), FH: new Int32Array(NF), FS: new Int32Array(NF), FC: new Int32Array(NF),
    FZ: new Int32Array(NF), FT: new Int32Array(NF), FL: new Int32Array(NF), FV: new Int32Array(NF), FP: new Int32Array(NF),
    W1: new Int32Array(NF), W2: new Int32Array(NF), F1: new Int32Array(NF), F2: new Int32Array(NF),
    ACT: new Int32Array(NF), SIP: new Int32Array(NF), DTM: new Int32Array(NF), STT: new Int32Array(NF),
    SAX: new Int32Array(NF), SAY: new Int32Array(NF), EAT: new Int32Array(NF), LD: new Int32Array(NF), FM: new Int32Array(NF), FO: new Int32Array(NF), GXX: new Int32Array(NF), GYY: new Int32Array(NF), GT: new Int32Array(NF),
    PX: new Int32Array(NF * SEG), PY: new Int32Array(NF * SEG), UX: new Int32Array(NF * SEG), UY: new Int32Array(NF * SEG),
    TEX: new Uint8Array(NF * SEG * 8),
    // food
    QX: new Int32Array(NP), QY: new Int32Array(NP), QA: new Int32Array(NP), QL: new Int32Array(NP), nq: 0,
    feedT: 120, startT: 0, rainT: 0, rainL: 0, rainN: 0, windX: 0, windY: 0, windT: 0,
    // clouds: the lattice now and where each point is heading, where it lies, how it drifts, and the light each cell gets
    CV: new Int32Array(LW * LH), CT: new Int32Array(LW * LH), cox: 0, coy: 0, cvx: 0, cvy: 0, cwT: 0, SN: new Uint16Array(NC),
    // the surface: this tick, last tick, slopes
    WA: new Int16Array(NC), WB: new Int16Array(NC),
    // the slopes, each row of cells spread across the 64 LED columns
    HX: new Int16Array(CH * W), HY: new Int16Array(CH * W), RX: new Int32Array(CW), RY: new Int32Array(CW),
    // the highest a row of cells stands, and the rows too low for any slope to show
    AM: new Int32Array(CH), Q: new Uint8Array(CH),
    // the bed and the view under the surface
    BR: new Uint8Array(NPX), BG: new Uint8Array(NPX), BB: new Uint8Array(NPX), DEP: new Uint8Array(NPX),
    VR: new Uint8Array(NPX), VG: new Uint8Array(NPX), VB: new Uint8Array(NPX),
    UR: new Uint8Array(NPX), UG: new Uint8Array(NPX), UB: new Uint8Array(NPX), SH: new Uint8Array(NPX), PO: new Uint8Array(NPX),
    SX0: new Int32Array(H), SX1: new Int32Array(H),
    SCOV: new Uint8Array(SCR * SCR), SCI: new Uint8Array(SCR * SCR),
    // tables that Murk sets
    TB: new Int32Array(256), WVR: new Int32Array(257), WVG: new Int32Array(257), WVB: new Int32Array(257), clar: 0,
    ORD: new Int32Array(NF), PAL: new Int32Array(32 * 3),
  };
}

// a fish's pattern: SEG bins down the body by 8 across, 0 base, 1 patch, 2 third
function texture(s, i) {
  const v = s.FV[i], T = s.TEX, o = i * SEG * 8;
  const fill = v === 2 ? 2 : 0;
  for (let k = 0; k < SEG * 8; k++) T[o + k] = fill;
  const blot = (uc, vc, ru, rv, c) => {
    // vc in eighths of a bin, so a blot can sit between bins
    for (let u = 1; u < SEG; u++)
      for (let b = 0; b < 8; b++) {
        const du = (u - uc) * 8, dv = b * 8 + 4 - vc;
        if (idiv(du * du, ru * ru) + idiv(dv * dv, rv * rv) < 64) T[o + u * 8 + b] = c;
      }
  };
  if (v === 0 || v === 6) {
    const n = 2 + rndi(3);
    for (let p = 0; p < n; p++) blot(1 + rndi(13), 20 + rndi(24), 2 + rndi(3), 2 + rndi(2), 1);
    if (v === 6) { const m = 1 + rndi(3); for (let p = 0; p < m; p++) blot(3 + rndi(10), 16 + rndi(32), 1 + rndi(2), 1, 2); }
  } else if (v === 1) {
    blot(2, 28, 2, 2, 1);
  } else if (v === 2) {
    const n = 2 + rndi(2);
    for (let p = 0; p < n; p++) blot(1 + rndi(12), 16 + rndi(32), 2 + rndi(3), 2 + rndi(2), 1);
    const m = 1 + rndi(2);
    for (let p = 0; p < m; p++) blot(2 + rndi(11), 8 + rndi(48), 2 + rndi(2), 2, 0);
  } else if (v === 3) {
    for (let u = 1; u < SEG - 2; u++) { T[o + u * 8 + 3] = 1; T[o + u * 8 + 4] = 1; }
  } else if (v === 4) {
    for (let u = 0; u < SEG; u++)
      for (let b = 0; b < 8; b++) {
        if (b < 2 || b > 5 || u < 2) T[o + u * 8 + b] = 1;
        else if (u < 4) T[o + u * 8 + b] = 2;
      }
  }
}

// the depths a fish keeps to, and how often it comes up to sip: near the top when it is fed often, low when it never is
const dlo = (k3) => 10 + (((256 - k3) * 100) >> 9);
const dsp = (k3) => 50 + (((256 - k3) * 80) >> 9);
const sipT = (k3) => 300 + (((256 - k3) * 1200) >> 9);

// a new fish in slot i; at the edge when it swims in, anywhere when the pond opens
function spawn(s, i, inside, n) {
  s.FV[i] = VORD[i];
  s.FL[i] = 16 + rndi(9);
  s.FC[i] = 40 + rndi(24);
  s.FS[i] = s.FC[i];
  s.F1[i] = 3 + rndi(5);
  s.F2[i] = 7 + rndi(9);
  s.W1[i] = rndi(65536);
  s.W2[i] = rndi(65536);
  s.FP[i] = rndi(65536);
  s.SIP[i] = 150 + rndi(sipT(s.k3));
  s.DTM[i] = 60 + rndi(300);
  s.STT[i] = 0;
  s.EAT[i] = 0;
  s.LD[i] = -1;
  s.FM[i] = 60 + rndi(240);
  s.FO[i] = 0;
  s.GXX[i] = (10 + rndi(44)) << 8;
  s.GYY[i] = (12 + rndi(104)) << 8;
  s.GT[i] = 150 + rndi(300);
  if (inside) {
    // the pond opens with each fish in its own band, top to bottom
    const band = idiv(100, n);
    s.FX[i] = (12 + rndi(40)) << 8;
    s.FY[i] = (14 + band * i + rndi(band)) << 8;
    s.GXX[i] = (10 + rndi(44)) << 8;
    s.GYY[i] = s.FY[i];
    s.FH[i] = rndi(65536);
    s.FZ[i] = (dlo(s.k3) + rndi(dsp(s.k3))) << 8;
  } else {
    const side = rndi(4);
    s.FX[i] = side === 0 ? -10 << 8 : side === 1 ? 74 << 8 : (8 + rndi(48)) << 8;
    s.FY[i] = side === 2 ? -12 << 8 : side === 3 ? 140 << 8 : (16 + rndi(96)) << 8;
    s.FH[i] = (ang(32 * 256 - s.FX[i], 64 * 256 - s.FY[i]) << 4) & 65535;
    s.FZ[i] = (60 + rndi(100)) << 8;
  }
  s.FT[i] = s.FZ[i];
  texture(s, i);
  // the body trails straight behind the head
  const hx = cosq(s.FH[i] >> 6), hy = sinq(s.FH[i] >> 6);
  const lk = idiv(s.FL[i] * 256, SEG - 1);
  for (let k = 0; k < SEG; k++) {
    s.PX[i * SEG + k] = s.FX[i] - ((hx * lk * k) >> 14);
    s.PY[i * SEG + k] = s.FY[i] - ((hy * lk * k) >> 14);
    s.UX[i * SEG + k] = hx >> 6;
    s.UY[i * SEG + k] = hy >> 6;
  }
  s.ACT[i] = 1;
}

// tables that follow Murk: how much light gets through by depth, and the colour the water adds
function murk(s) {
  const m = s.k4 + 256; // 0..512
  const kk = 14 + idiv(m * m * 236, 262144);
  let t = 16384;
  for (let d = 0; d < 256; d++) { s.TB[d] = t >> 6; t = (t * (16384 - kk)) >> 14; }
  const wr = 8 + ((m * 22) >> 9), wg = 22 + ((m * 34) >> 9), wb = 28 + ((m * 2) >> 9);
  for (let T = 0; T <= 256; T++) {
    s.WVR[T] = (wr * (256 - T)) >> 8;
    s.WVG[T] = (wg * (256 - T)) >> 8;
    s.WVB[T] = (wb * (256 - T)) >> 8;
  }
  s.clar = s.TB[220];
}

// the pebble bed, and how deep it lies
function bed(s) {
  // one pebble in each 6 x 6 cell, nudged off the cell's centre
  const GW = 12, GH = 23;
  const cx = new Int32Array(GW * GH), cy = new Int32Array(GW * GH), cr = new Int32Array(GW * GH), cc = new Int32Array(GW * GH);
  for (let g = 0; g < GW * GH; g++) {
    cx[g] = ((g % GW) * 6 + 1 + rndi(4)) * 16;
    cy[g] = (((g / GW) | 0) * 6 + 1 + rndi(4)) * 16;
    cr[g] = 40 + rndi(32);
    cc[g] = rndi(6);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = (x / 6) | 0, gy = (y / 6) | 0;
      let b1 = 1 << 30, b2 = 1 << 30, bi = 0;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const qx = gx + ox, qy = gy + oy;
          if (qx < 0 || qy < 0 || qx >= GW || qy >= GH) continue;
          const g = qy * GW + qx;
          const dx = x * 16 + 8 - cx[g], dy = y * 16 + 8 - cy[g];
          const d = idiv((dx * dx + dy * dy) * 64, cr[g]);
          if (d < b1) { b2 = b1; b1 = d; bi = g; } else if (d < b2) b2 = d;
        }
      // dark in the gaps where two pebbles meet, lit toward the upper left of each
      const gap = b2 - b1;
      const edge = gap > 2048 ? 256 : (gap * 256) >> 11;
      const g = bi;
      const lx = x * 16 + 8 - cx[g], ly = y * 16 + 8 - cy[g];
      let lit = 200 - ((lx + ly) >> 1);
      lit = lit < 120 ? 120 : lit > 280 ? 280 : lit;
      const f = (lit * (20 + ((edge * 180) >> 8))) >> 8;
      const p = PEB[cc[g]];
      const i = y * W + x;
      s.BR[i] = Math.min(255, (p[0] * f) >> 8);
      s.BG[i] = Math.min(255, (p[1] * f) >> 8);
      s.BB[i] = Math.min(255, (p[2] * f) >> 8);
      // the bed slopes down from the banks to a deep middle
      const ex = x < 32 ? x : 63 - x, ey = y < 64 ? y : 127 - y;
      const e = ex < ey ? ex : ey;
      s.DEP[i] = e >= 24 ? 250 : 170 + ((e * 80) / 24 | 0);
    }
}

// the light on one row of cells: 280 in sun, down to 150 under a thick cloud
function sky(s, cy) {
  const CV = s.CV;
  const lv = ((cy * 256 + s.coy) * 21846) >> 18; // in lattice steps, Q8
  const j0 = (lv >> 8) % LH, j1 = (j0 + 1) % LH, fv = SS[lv & 255];
  for (let cx = 0; cx < CW; cx++) {
    const lu = ((cx * 256 + s.cox) * 21846) >> 18;
    const i0 = (lu >> 8) % LW, i1 = (i0 + 1) % LW, fu = SS[lu & 255];
    const a0 = CV[j0 * LW + i0], b0 = CV[j1 * LW + i0];
    const a = a0 + (((CV[j0 * LW + i1] - a0) * fu) >> 8), b = b0 + (((CV[j1 * LW + i1] - b0) * fu) >> 8);
    const c = a + (((b - a) * fv) >> 8);
    let cover = (c - 120) * 2;
    cover = cover < 0 ? 0 : cover > 256 ? 256 : cover;
    s.SN[cy * CW + cx] = 280 - ((cover * 130) >> 8);
  }
}

// the bed as the water and the sky show it, one row of cells
function see(s, cy) {
  const TB = s.TB, DEP = s.DEP, SN = s.SN;
  sky(s, cy);
  for (let y = 2 * cy; y < 2 * cy + 2; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const T = TB[DEP[p]], S = SN[cy * CW + (x >> 1)];
      const l = (T * S) >> 8;
      s.VR[p] = ((s.BR[p] * l) >> 8) + ((s.WVR[T] * S) >> 8);
      s.VG[p] = ((s.BG[p] * l) >> 8) + ((s.WVG[T] * S) >> 8);
      s.VB[p] = ((s.BB[p] * l) >> 8) + ((s.WVB[T] * S) >> 8);
    }
}

function scatterFood(s) {
  // a hand on the bank throws a handful a little way out
  const k3 = s.k3;
  const n = 6 + ((k3 + 256) * 14 >> 9) + rndi(4);
  const side = rndi(4);
  let fx, fy;
  if (side < 2) { fx = side === 0 ? 10 + rndi(14) : 40 + rndi(14); fy = 18 + rndi(92); }
  else { fx = 12 + rndi(40); fy = side === 2 ? 12 + rndi(20) : 96 + rndi(20); }
  for (let p = 0; p < n; p++) {
    let q = -1;
    for (let j = 0; j < NP; j++) if (s.QL[j] === 0) { q = j; break; }
    if (q < 0) break;
    const r = 1 + rndi(6), a = rndi(1024);
    s.QX[q] = (fx << 8) + ((cosq(a) * r) >> 6);
    s.QY[q] = (fy << 8) + ((sinq(a) * r) >> 6);
    s.QA[q] = -1 - rndi(10); // lands a few ticks apart
    s.QL[q] = 1;
  }
}

function tick(s) {
  s.now++;
  const now = s.now;
  // wind that drifts the food
  if (--s.windT <= 0) {
    s.windT = 300 + rndi(600);
    const a = rndi(1024), m = rndi(5);
    s.windX = (cosq(a) * m) >> 14;
    s.windY = (sinq(a) * m) >> 14;
  }
  // clouds drift on their own wind and slowly change shape; a sixteenth of the rows takes up the new light each tick
  if (--s.cwT <= 0) {
    s.cwT = 1800 + rndi(3600);
    const a = rndi(1024), m = 3 + rndi(6);
    s.cvx = (cosq(a) * m) >> 14;
    s.cvy = (sinq(a) * m) >> 14;
  }
  s.cox += s.cvx;
  s.coy += s.cvy;
  if (s.cox < 0) s.cox += CXW; else if (s.cox >= CXW) s.cox -= CXW;
  if (s.coy < 0) s.coy += CYW; else if (s.coy >= CYW) s.coy -= CYW;
  if (now % 45 === 0) {
    const j = rndi(LW * LH);
    s.CT[j] = rndi(256);
  }
  for (let j = 0; j < LW * LH; j++) {
    if (s.CV[j] < s.CT[j]) s.CV[j]++;
    else if (s.CV[j] > s.CT[j]) s.CV[j]--;
  }
  for (let cy = now & 15; cy < CH; cy += 16) see(s, cy);
  // food
  if (s.k3 > -240) {
    if (--s.feedT <= 0) {
      scatterFood(s);
      const span = 150 + (((256 - s.k3) * (256 - s.k3) * 1000) >> 18);
      s.feedT = span + rndi(span);
    }
  }
  let nq = 0;
  for (let q = 0; q < NP; q++) {
    if (s.QL[q] === 0) continue;
    s.QA[q]++;
    if (s.QA[q] === 0) drop(s, s.QX[q], s.QY[q], -900);
    if (s.QA[q] > 0) {
      s.QX[q] += s.windX + ((sinq((now * 5 + q * 97) & 1023) * 3) >> 14);
      s.QY[q] += s.windY + ((sinq((now * 4 + q * 61) & 1023) * 3) >> 14);
      nq++;
      if (s.QA[q] > 1100 || s.QX[q] < -512 || s.QX[q] > 16896 || s.QY[q] < -512 || s.QY[q] > 33280) s.QL[q] = 0;
    } else nq++;
  }
  s.nq = nq;
  // something startles the pond
  if (--s.startT <= 0) {
    s.startT = 1800 + rndi(2700);
    if (now > 60) {
      const sx = (8 + rndi(48)) << 8, sy = (10 + rndi(108)) << 8;
      for (let i = 0; i < NF; i++) {
        if (s.ACT[i] === 0) continue;
        s.STT[i] = 25 + rndi(25);
        s.SAX[i] = s.FX[i] - sx;
        s.SAY[i] = s.FY[i] - sy;
        s.FT[i] = (200 + rndi(40)) << 8;
        if (s.FZ[i] < 50 << 8) {
          const t = i * SEG + SEG - 1;
          drop(s, s.PX[t], s.PY[t], -3600);
        }
      }
    }
  }
  // a shower now and then
  if (s.rainL > 0) {
    s.rainL--;
    const half = s.rainN >> 1, e = s.rainL > half ? s.rainN - s.rainL : s.rainL;
    const rate = idiv(e * 900, half + 1);
    if (rndi(256) < rate) drop(s, rndi(64) << 8, rndi(128) << 8, -500 - rndi(500));
    if (rndi(256) < rate - 256) drop(s, rndi(64) << 8, rndi(128) << 8, -500 - rndi(500));
  } else if (--s.rainT <= 0) {
    s.rainT = 2700 + rndi(4500);
    s.rainN = 450 + rndi(450);
    s.rainL = s.rainN;
  }
  // fish
  const want = KOI[(s.k2 + 128) >> 8];
  let act = 0;
  for (let i = 0; i < NF; i++) if (s.ACT[i] === 1) act++;
  if (act < want) {
    for (let i = 0; i < NF && act < want; i++) if (s.ACT[i] === 0) { spawn(s, i, 0, 0); act++; }
  } else if (act > want) {
    for (let i = NF - 1; i >= 0 && act > want; i--) if (s.ACT[i] === 1) { s.ACT[i] = 2; act--; }
  }
  const fw = (s.k1 + 256) >> 1; // follow 0..256
  const reach = 12 + ((fw * 40) >> 8); // how far a fish looks for one to follow, LEDs
  const sep = 80 + (((256 - fw) * 96) >> 8); // how close it lets another come, sixteenths of a LED
  for (let i = 0; i < NF; i++) {
    if (s.ACT[i] === 0) continue;
    const x = s.FX[i], y = s.FY[i];
    const hd = s.FH[i];
    const hx = cosq(hd >> 6), hy = sinq(hd >> 6);
    let dx = hx >> 4, dy = hy >> 4; // keep on, 1024
    let turn = 0;
    let target = s.FC[i];
    let maxT = 360;
    // two slow swings of its own
    s.W1[i] = (s.W1[i] + s.F1[i]) & 65535;
    s.W2[i] = (s.W2[i] + s.F2[i]) & 65535;
    turn += (sinq(s.W1[i] >> 6) * 5 + sinq(s.W2[i] >> 6) * 3) >> 12;
    const lx = x >> 8, ly = y >> 8;
    if (s.ACT[i] === 2) {
      // leaving: head for the nearest edge and go
      const ex = lx < 32 ? -1 : 1, ey = ly < 64 ? -1 : 1;
      const nx = lx < 32 ? lx : 63 - lx, ny = ly < 64 ? ly : 127 - ly;
      if (nx < ny) dx += ex * 2048; else dy += ey * 2048;
      if (lx < -16 || lx > 80 || ly < -18 || ly > 146) { s.ACT[i] = 0; continue; }
    } else {
      // somewhere in the pond to make for, picked again every few seconds or on arriving
      const gx = (s.GXX[i] - x) >> 4, gy = (s.GYY[i] - y) >> 4;
      const gd = isqrt(gx * gx + gy * gy + 1);
      if (--s.GT[i] <= 0 || gd < 96) {
        s.GXX[i] = (10 + rndi(44)) << 8;
        s.GYY[i] = (12 + rndi(104)) << 8;
        s.GT[i] = 150 + rndi(300);
      }
      dx += idiv(gx * 420, gd + 1);
      dy += idiv(gy * 420, gd + 1);
      // keep off the banks
      const M = 10;
      if (lx < M) dx += (M - lx) * 160;
      if (lx > 63 - M) dx -= (lx - 63 + M) * 160;
      if (ly < M) dy += (M - ly) * 160;
      if (ly > 127 - M) dy -= (ly - 127 + M) * 160;
    }
    // a fish takes a mood to follow for a while, more often as Follow turns up
    if (--s.FM[i] <= 0) {
      s.FO[i] = rndi(256) < fw ? 1 : 0;
      s.FM[i] = s.FO[i] ? 150 + rndi(150 + fw) : 90 + rndi(400 - fw);
    }
    const fo = fw >= 240 ? 1 : fw <= 16 ? 0 : s.FO[i];
    // keep off other fish, and look for one to follow
    let best = -1, bd = reach * reach;
    let ax = 0, ay = 0;
    for (let j = 0; j < NF; j++) {
      if (j === i || s.ACT[j] === 0) continue;
      const ox = (s.FX[j] - x) >> 4, oy = (s.FY[j] - y) >> 4;
      const d2 = (ox * ox + oy * oy) >> 8; // LEDs squared
      // off its head, its middle and its tail, unless one of us swims well above the other
      const dz = s.FZ[j] - s.FZ[i];
      if (d2 < 1296 && dz < 70 << 8 && dz > -(70 << 8)) {
        for (let k = 0; k < SEG; k += 5) {
          const px = (s.PX[j * SEG + k] - x) >> 4, py = (s.PY[j * SEG + k] - y) >> 4;
          const e2 = px * px + py * py;
          if (e2 < sep * sep) {
            const d = isqrt(e2 + 1);
            const push = ((sep - d) * (300 - fw)) >> 5;
            dx -= idiv(px * push, d + 1);
            dy -= idiv(py * push, d + 1);
          }
        }
      }
      if (d2 < 400) { ax += cosq(s.FH[j] >> 6); ay += sinq(s.FH[j] >> 6); }
      // its tail, ahead of us
      const t = j * SEG + SEG - 1;
      const tx = (s.PX[t] - x) >> 4, ty = (s.PY[t] - y) >> 4;
      const td = (tx * tx + ty * ty) >> 8;
      if (fo && td < bd && tx * (hx >> 8) + ty * (hy >> 8) > 0 && td * 4 < d2 * 3) {
        // never one that is following us, however far down the line
        let c = j, n = 0;
        while (c >= 0 && c !== i && n < NF) { c = s.LD[c]; n++; }
        if (c !== i) { bd = td; best = j; }
      }
    }
    s.LD[i] = best;
    if (best >= 0) {
      const t = best * SEG + SEG - 1;
      const tx = s.PX[t] - ((s.UX[t] * 3) << 0) - x, ty = s.PY[t] - ((s.UY[t] * 3) << 0) - y;
      const td = isqrt(((tx >> 4) * (tx >> 4) + (ty >> 4) * (ty >> 4)) + 1);
      const pull = 512 + fw * 6;
      dx += idiv((tx >> 4) * pull, td + 1);
      dy += idiv((ty >> 4) * pull, td + 1);
      if (td < 48) target = s.FC[i] - 6; else target = s.FC[i] + 10;
    }
    dx += (ax * fw) >> 16;
    dy += (ay * fw) >> 16;
    // food
    let eating = 0;
    if (s.nq > 0 && s.STT[i] === 0 && s.ACT[i] === 1) {
      let qb = -1, qd = 40 * 40;
      for (let q = 0; q < NP; q++) {
        if (s.QL[q] === 0 || s.QA[q] < 4) continue;
        const ox = (s.QX[q] - x) >> 4, oy = (s.QY[q] - y) >> 4;
        const d2 = (ox * ox + oy * oy) >> 8;
        if (d2 < qd) { qd = d2; qb = q; }
      }
      if (qb >= 0) {
        eating = 1;
        const ox = (s.QX[qb] - x) >> 4, oy = (s.QY[qb] - y) >> 4;
        const d = isqrt(ox * ox + oy * oy + 1);
        dx += idiv(ox * 4096, d + 1);
        dy += idiv(oy * 4096, d + 1);
        target = (s.FC[i] * 7) >> 2;
        maxT = 640;
        s.FT[i] = 0;
        // the mouth takes it
        const mx = x + ((hx * s.FL[i]) >> 10), my = y + ((hy * s.FL[i]) >> 10);
        const mdx = (s.QX[qb] - mx) >> 4, mdy = (s.QY[qb] - my) >> 4;
        if (mdx * mdx + mdy * mdy < 40 * 40 && s.FZ[i] < 30 << 8) {
          s.QL[qb] = 0;
          drop(s, s.QX[qb], s.QY[qb], -2600);
          s.EAT[i] = 8;
        }
      }
    }
    // bolting
    if (s.STT[i] > 0) {
      s.STT[i]--;
      const ox = s.SAX[i] >> 4, oy = s.SAY[i] >> 4;
      const d = isqrt(ox * ox + oy * oy + 1);
      dx += idiv(ox * 6144, d + 1);
      dy += idiv(oy * 6144, d + 1);
      target = s.FC[i] * 4;
      maxT = 1400;
    }
    // turn toward the sum
    const da = ((ang(dx, dy) << 4) - hd) << 16 >> 16;
    let tt = da > maxT ? maxT : da < -maxT ? -maxT : da;
    tt += turn;
    s.FH[i] = (hd + tt) & 65535;
    s.FS[i] += (target - s.FS[i]) >> 3;
    const nh = s.FH[i] >> 6;
    s.FX[i] += (cosq(nh) * s.FS[i]) >> 14;
    s.FY[i] += (sinq(nh) * s.FS[i]) >> 14;
    // depth
    if (!eating && s.STT[i] === 0 && --s.DTM[i] <= 0) {
      s.DTM[i] = 120 + rndi(330);
      s.FT[i] = (dlo(s.k3) + rndi(dsp(s.k3))) << 8;
    }
    if (!eating && s.STT[i] === 0 && --s.SIP[i] <= 0) {
      s.SIP[i] = 150 + rndi(sipT(s.k3));
      s.FT[i] = 0;
      s.DTM[i] = 70 + rndi(40);
    }
    const dz = s.FT[i] - s.FZ[i];
    if (dz > 8) s.FZ[i] += (dz >> 5) + 8;
    else if (dz < -8) s.FZ[i] -= (-dz >> 4) + 8;
    else s.FZ[i] = s.FT[i];
    // a sip breaks the surface
    if (s.FZ[i] < 6 << 8 && s.FT[i] === 0 && !eating && (now + i * 7) % 23 === 0) {
      drop(s, x + ((hx * s.FL[i]) >> 10), y + ((hy * s.FL[i]) >> 10), -1800);
    }
    if (s.EAT[i] > 0) s.EAT[i]--;
    // the tail beat runs back along the body
    s.FP[i] = (s.FP[i] + 900 + s.FS[i] * 24) & 65535;
    // the body follows the head
    const o = i * SEG;
    const lk = idiv(s.FL[i] * 256, SEG - 1);
    s.PX[o] = s.FX[i];
    s.PY[o] = s.FY[i];
    s.UX[o] = cosq(nh) >> 6;
    s.UY[o] = sinq(nh) >> 6;
    for (let k = 1; k < SEG; k++) {
      const ex = s.PX[o + k] - s.PX[o + k - 1], ey = s.PY[o + k] - s.PY[o + k - 1];
      const d = isqrt(((ex >> 2) * (ex >> 2) + (ey >> 2) * (ey >> 2))) << 2;
      if (d > 0) {
        s.PX[o + k] = s.PX[o + k - 1] + idiv(ex * lk, d);
        s.PY[o + k] = s.PY[o + k - 1] + idiv(ey * lk, d);
        s.UX[o + k] = idiv(-ex * 256, d);
        s.UY[o + k] = idiv(-ey * 256, d);
      }
    }
    // a tail slap when it bolts at the surface
    if (s.STT[i] > 0 && s.FZ[i] < 40 << 8 && (now & 3) === 0) drop(s, s.PX[o + SEG - 1], s.PY[o + SEG - 1], -1500);
  }
  // the surface: a damped wave, banks reflecting
  const A = s.WA, B = s.WB;
  for (let cy = 0; cy < CH; cy++) {
    const r = cy * CW;
    let am = 0;
    for (let cx = 0; cx < CW; cx++) {
      const c = r + cx, a = A[c];
      const e = cx > 0 ? A[c - 1] : a, w = cx < CW - 1 ? A[c + 1] : a;
      const n = cy > 0 ? A[c - CW] : a, so = cy < CH - 1 ? A[c + CW] : a;
      let v = 2 * a - B[c] + (((e + w + n + so - 4 * a) * 34) >> 8);
      v -= v >> 6;
      v = clampW(v);
      B[c] = v;
      if (v > am) am = v;
      else if (-v > am) am = -v;
    }
    s.AM[cy] = am;
  }
  s.WA = B;
  s.WB = A;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (s.k4 !== s.lm) {
    murk(s);
    s.lm = s.k4;
    if (s.init) for (let cy = 0; cy < CH; cy++) see(s, cy);
  }
  if (!s.init) {
    s.init = 1;
    bed(s);
    for (let j = 0; j < LW * LH; j++) { s.CV[j] = rndi(256); s.CT[j] = s.CV[j]; }
    s.cox = rndi(CXW);
    s.coy = rndi(CYW);
    for (let cy = 0; cy < CH; cy++) see(s, cy);
    const n = KOI[(s.k2 + 128) >> 8];
    for (let i = 0; i < n; i++) spawn(s, i, 1, n);
    s.feedT = 9999;
    s.startT = 2400 + rndi(1800);
    s.rainT = 3600 + rndi(3600);
    s.windT = 0;
    for (let t = 0; t < WARM; t++) tick(s);
    // the first handful: at four seconds at the opening, at one when Feed is all the way up
    s.feedT = 30 + (((256 - s.k3) * 90) >> 8);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// draw fish i into the view under the surface
function fish(s, i) {
  const o = i * SEG;
  const L = s.FL[i];
  const z = s.FZ[i] >> 8;
  const T = s.TB[z];
  // the light where its head is
  const hx = s.FX[i] >> 9, hy = s.FY[i] >> 9;
  const S = s.SN[(hy < 0 ? 0 : hy > CH - 1 ? CH - 1 : hy) * CW + (hx < 0 ? 0 : hx > CW - 1 ? CW - 1 : hx)];
  const wr = (s.WVR[T] * S) >> 8, wg = (s.WVG[T] * S) >> 8, wb = (s.WVB[T] * S) >> 8;
  // the fish's colours, lit and sunk
  const pal = PALS[s.FV[i]], P = s.PAL;
  for (let c = 0; c < 4; c++)
    for (let b = 0; b < 8; b++) {
      const e = (c * 8 + b) * 3;
      const l = (SHD[b] * T * S) >> 16;
      const r = ((pal[c][0] * l) >> 8) + wr, g = ((pal[c][1] * l) >> 8) + wg, bb = ((pal[c][2] * l) >> 8) + wb;
      P[e] = r > 255 ? 255 : r;
      P[e + 1] = g > 255 ? 255 : g;
      P[e + 2] = bb > 255 ? 255 : bb;
    }
  // a box round the body
  let x0 = 1 << 30, y0 = 1 << 30, x1 = -(1 << 30), y1 = -(1 << 30);
  for (let k = 0; k < SEG; k++) {
    const px = s.PX[o + k], py = s.PY[o + k];
    if (px < x0) x0 = px; if (px > x1) x1 = px;
    if (py < y0) y0 = py; if (py > y1) y1 = py;
  }
  const pad = (L * 40 + 1024) >> 8;
  let bx0 = (x0 >> 8) - pad, by0 = (y0 >> 8) - pad, bx1 = (x1 >> 8) + pad + 1, by1 = (y1 >> 8) + pad + 1;
  if (bx1 - bx0 > SCR) bx1 = bx0 + SCR;
  if (by1 - by0 > SCR) by1 = by0 + SCR;
  if (bx0 < 0) bx0 = 0; if (by0 < 0) by0 = 0; if (bx1 > W) bx1 = W; if (by1 > H) by1 = H;
  if (bx0 >= bx1 || by0 >= by1) return;
  const SC = s.SCOV, SI = s.SCI;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) SC[(y - by0) * SCR + (x - bx0)] = 0;
  // how sharp the edge is: a LED's ramp near the surface, four deep down
  const sharp = 256 - ((z * 190) >> 8);
  const tex = s.TEX;
  const beat = 10 + (s.FS[i] >> 3);
  const ph = s.FP[i] >> 6;
  const stamp = (cx, cy, r, nx, ny, u, cap, fin) => {
    const r2 = r * r;
    const inv = idiv(65536, 2 * r);
    const invr = idiv(65536, r);
    // the cover reaches nothing a little past r + 128 / sharp LEDs
    const ro = r + idiv(40000, sharp);
    let qx0 = (cx - ro) >> 8, qx1 = (cx + ro) >> 8, qy0 = (cy - ro) >> 8, qy1 = (cy + ro) >> 8;
    if (qx0 < bx0) qx0 = bx0; if (qy0 < by0) qy0 = by0; if (qx1 >= bx1) qx1 = bx1 - 1; if (qy1 >= by1) qy1 = by1 - 1;
    for (let y = qy0; y <= qy1; y++) {
      const ddy = y * 256 + 128 - cy;
      for (let x = qx0; x <= qx1; x++) {
        const si = (y - by0) * SCR + (x - bx0);
        if (SC[si] === 255) continue;
        const ddx = x * 256 + 128 - cx;
        const d2 = ddx * ddx + ddy * ddy;
        const e = ((r2 - d2) >> 4) * inv >> 12;
        let a = 128 + ((e * sharp) >> 8);
        if (a <= 0) continue;
        if (a > cap) a = cap;
        if (a <= SC[si]) continue;
        SC[si] = a;
        const lat = ((ddx * nx + ddy * ny) >> 8) * invr >> 8;
        let b = (lat + 256) >> 6;
        b = b < 0 ? 0 : b > 7 ? 7 : b;
        const ab = lat < 0 ? -lat : lat;
        let sb = ab >> 5;
        if (sb > 7) sb = 7;
        const c = fin ? 3 : tex[(o + u) * 8 + b];
        SI[si] = c * 8 + sb;
      }
    }
  };
  // fins first so the body wins where they meet
  {
    const q = o + 3;
    const nx = -s.UY[q], ny = s.UX[q];
    const side = L * PROF[3] + 205 + ((sinq(ph * 2 + 300) * 60) >> 14);
    for (let sd = -1; sd <= 1; sd += 2) {
      const fx = s.PX[q] + ((nx * side * sd) >> 8) - s.UX[q] * 2;
      const fy = s.PY[q] + ((ny * side * sd) >> 8) - s.UY[q] * 2;
      stamp(fx, fy, L * 15, nx, ny, 3, 130, 1);
    }
  }
  {
    const t = o + SEG - 1;
    const nx = -s.UY[t], ny = s.UX[t];
    const sw = (L * beat * AMP[SEG - 1]) >> 8;
    const off = (sw * sinq(ph - (SEG - 1) * 64 - 90)) >> 14;
    const bx = s.PX[t] - ((s.UX[t] * L * 20) >> 8), by = s.PY[t] - ((s.UY[t] * L * 20) >> 8);
    for (let sd = -1; sd <= 1; sd += 2) {
      const lat = off + sd * L * 13;
      stamp(bx + ((nx * lat) >> 8), by + ((ny * lat) >> 8), L * 12, nx, ny, SEG - 1, 150, 1);
    }
  }
  for (let k = SEG - 1; k >= 0; k--) {
    const q = o + k;
    const nx = -s.UY[q], ny = s.UX[q];
    const sw = (L * beat * AMP[k]) >> 8;
    const off = (sw * sinq(ph - k * 64)) >> 14;
    const r = L * PROF[k];
    stamp(s.PX[q] + ((nx * off) >> 8), s.PY[q] + ((ny * off) >> 8), r < 210 ? 210 : r, nx, ny, k, 255, 0);
  }
  // onto the view
  const UR = s.UR, UG = s.UG, UB = s.UB;
  for (let y = by0; y < by1; y++)
    for (let x = bx0; x < bx1; x++) {
      const si = (y - by0) * SCR + (x - bx0);
      const a = SC[si];
      if (a === 0) continue;
      const p = y * W + x, e = SI[si] * 3;
      UR[p] += ((P[e] - UR[p]) * a) >> 8;
      UG[p] += ((P[e + 1] - UG[p]) * a) >> 8;
      UB[p] += ((P[e + 2] - UB[p]) * a) >> 8;
    }
}

// fish i's shadow on the bed, soft and offset toward the lower right by its height above it
function shadow(s, i, str) {
  const o = i * SEG;
  const L = s.FL[i];
  const h = 230 - (s.FZ[i] >> 8);
  const ox = (h * 3) << 0, oy = (h * 5) << 0;
  const SH = s.SH;
  for (let k = 0; k < SEG; k += 3) {
    const q = o + k;
    const r = L * PROF[k] + 200;
    const cx = s.PX[q] + ox, cy = s.PY[q] + oy;
    const ro = r + 300;
    let qx0 = (cx - ro) >> 8, qx1 = (cx + ro) >> 8, qy0 = (cy - ro) >> 8, qy1 = (cy + ro) >> 8;
    if (qx0 < 0) qx0 = 0; if (qy0 < 0) qy0 = 0; if (qx1 > W - 1) qx1 = W - 1; if (qy1 > H - 1) qy1 = H - 1;
    const r2 = r * r, inv = idiv(65536, 2 * r);
    for (let y = qy0; y <= qy1; y++) {
      if (qx0 < s.SX0[y]) s.SX0[y] = qx0;
      if (qx1 > s.SX1[y]) s.SX1[y] = qx1;
      const ddy = y * 256 + 128 - cy;
      for (let x = qx0; x <= qx1; x++) {
        const ddx = x * 256 + 128 - cx;
        const e = ((r2 - ddx * ddx - ddy * ddy) >> 4) * inv >> 12;
        let a = 128 + (e >> 1);
        if (a <= 0) continue;
        if (a > 255) a = 255;
        a = (a * str) >> 8;
        const p = y * W + x;
        if (a > SH[p]) SH[p] = a;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const SH = s.SH, TB = s.TB, DEP = s.DEP;
  // the bed through the water
  const BR = s.BR, BG = s.BG, BB = s.BB, UR = s.UR, UG = s.UG, UB = s.UB;
  const WVR = s.WVR, WVG = s.WVG, WVB = s.WVB;
  UR.set(s.VR);
  UG.set(s.VG);
  UB.set(s.VB);
  // shadows on the bed only where it can be seen, darkening it only where they fall
  const str = (s.clar * 150) >> 8;
  if (str > 6) {
    s.SX0.fill(W);
    s.SX1.fill(-1);
    for (let i = 0; i < NF; i++) if (s.ACT[i] !== 0) shadow(s, i, str);
    for (let y = 0; y < H; y++)
      for (let x = s.SX0[y]; x <= s.SX1[y]; x++) {
        const p = y * W + x, sh = SH[p];
        if (sh === 0) continue;
        SH[p] = 0;
        const T = TB[DEP[p]], S = s.SN[(y >> 1) * CW + (x >> 1)];
        const l = (((T * (256 - sh)) >> 8) * S) >> 8;
        UR[p] = ((BR[p] * l) >> 8) + ((WVR[T] * S) >> 8);
        UG[p] = ((BG[p] * l) >> 8) + ((WVG[T] * S) >> 8);
        UB[p] = ((BB[p] * l) >> 8) + ((WVB[T] * S) >> 8);
      }
  }
  // fish from the deepest up
  const ORD = s.ORD;
  let n = 0;
  for (let i = 0; i < NF; i++) {
    if (s.ACT[i] === 0) continue;
    let j = n++;
    while (j > 0 && s.FZ[ORD[j - 1]] < s.FZ[i]) { ORD[j] = ORD[j - 1]; j--; }
    ORD[j] = i;
  }
  for (let j = 0; j < n; j++) fish(s, ORD[j]);
  // the surface's slopes, each row of cells spread across the LED columns
  // LED 2m + 1 sits a quarter of the way from cell m to cell m + 1, LED 2m + 2 three quarters.
  // A row of cells is quiet when every height in it and beside it is under 64, so no slope reaches 128
  const A = s.WA, RX = s.RX, RY = s.RY, HX = s.HX, HY = s.HY, AM = s.AM, Q = s.Q;
  for (let cy = 0; cy < CH; cy++) Q[cy] = AM[cy] < 64 && (cy === 0 || AM[cy - 1] < 64) && (cy === CH - 1 || AM[cy + 1] < 64) ? 1 : 0;
  for (let cy = 0; cy < CH; cy++) {
    // only a row an LED row that is not quiet reads
    if (Q[cy] && (cy === 0 || Q[cy - 1]) && (cy === CH - 1 || Q[cy + 1])) continue;
    for (let cx = 0; cx < CW; cx++) {
      const c = cy * CW + cx;
      RX[cx] = (cx < CW - 1 ? A[c + 1] : A[c]) - (cx > 0 ? A[c - 1] : A[c]);
      RY[cx] = (cy < CH - 1 ? A[c + CW] : A[c]) - (cy > 0 ? A[c - CW] : A[c]);
    }
    const o = cy * W;
    HX[o] = RX[0];
    HY[o] = RY[0];
    for (let m = 0; m < CW - 1; m++) {
      const dx = RX[m + 1] - RX[m], dy = RY[m + 1] - RY[m];
      HX[o + 2 * m + 1] = RX[m] + ((dx * 64) >> 8);
      HX[o + 2 * m + 2] = RX[m] + ((dx * 192) >> 8);
      HY[o + 2 * m + 1] = RY[m] + ((dy * 64) >> 8);
      HY[o + 2 * m + 2] = RY[m] + ((dy * 192) >> 8);
    }
    HX[o + W - 1] = RX[CW - 1];
    HY[o + W - 1] = RY[CW - 1];
  }
  // the food floats on top: how much of each LED a pellet covers
  const PO = s.PO;
  PO.fill(0);
  for (let q = 0; q < NP; q++) {
    if (s.QL[q] === 0 || s.QA[q] < 0) continue;
    const cx = s.QX[q] - 128, cy = s.QY[q] - 128;
    const soak = s.QA[q] > 800 ? 256 - idiv((s.QA[q] - 800) * 256, 300) : 256;
    const x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
    for (let j = 0; j < 4; j++) {
      const x = x0 + (j & 1), y = y0 + (j >> 1);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const wx = j & 1 ? fx : 256 - fx, wy = j & 2 ? fy : 256 - fy;
      const a = ((((wx * wy) >> 8) * soak) >> 8) + 40;
      const p = y * W + x;
      const v = PO[p] + a;
      PO[p] = v > 255 ? 255 : v;
    }
  }
  // look through it: each LED reads the view a little off where the surface tilts, and the tilt toward the sky shines
  for (let y = 0; y < H; y++) {
    const fy = (2 * y - 1) * 64;
    const cy0 = fy < 0 ? 0 : fy >> 8, ty = fy < 0 ? 0 : fy & 255;
    const cy1 = cy0 < CH - 1 ? cy0 + 1 : cy0;
    const o0 = cy0 * W, o1 = cy1 * W;
    // where the water is still the view is not bent and nothing shines
    const still = Q[cy0] && Q[cy1];
    for (let x = 0; x < W; x++) {
      let p = y * W + x, sp = 0;
      if (!still) {
        const ga = HX[o0 + x], gx = ga + (((HX[o1 + x] - ga) * ty) >> 8);
        const ha = HY[o0 + x], gy = ha + (((HY[o1 + x] - ha) * ty) >> 8);
        let sx = x + ((gx + 512) >> 10), sy = y + ((gy + 512) >> 10);
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
        sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
        p = sy * W + sx;
        sp = (-(gx + gy)) >> 4;
        sp = sp < 0 ? 0 : sp > 255 ? 255 : sp;
      }
      let r = UR[p] + GLR[sp], g = UG[p] + GLG[sp], b = UB[p] + GLB[sp];
      const po = PO[y * W + x];
      if (po > 0) {
        r += ((206 - r) * po) >> 8;
        g += ((148 - g) * po) >> 8;
        b += ((84 - b) * po) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
