// ===== Patternflow pattern =====
// Title:   Card House
// Family:  cardhouse
// Idea:    Playing cards are leaned together in pairs and roofed over storey by storey into a pyramid, and when one card slips only the cards that leaned or rested on it follow it down, so every fall bites a different notch out of the house, the cards come to rest on the felt, and the hands build again on what is still standing with whichever deck comes to hand.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 541; a house of cards stands only by friction at the feet of each leaning pair, so a card that slips takes down exactly the cards it was holding up
// Round:   541
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Storeys=0..4, Grip=-1..1, Hand=-1..1
//
// Knob 1: Lean. How far each pair of cards leans apart. At -1 the cards stand almost upright and the house is a tall narrow spire that seldom slips; at 1 they splay wide, the house is low and broad and its feet slip easily.
// Knob 2: Storeys. How many storeys the pyramid has, from four to eight; the cards shrink to fit the panel. Turning it brings the whole house down and the hands start again at the new size.
// Knob 3: Grip. How well the feet hold on the felt. At -1 a slip runs on through the neighbours and most falls take the whole house; at 1 a card that slips takes down only what stood on it, and the house stands with notches in it.
// Knob 4: Hand. The builder's hand. At -1 it shakes: every card goes in askew and the hand now and then knocks the house; at 1 every card is set true.
//
// The picture. A green baize table under a lamp in a dark room, the house of cards on it seen a little from above and to the right. The cards have coloured backs with a pale oval and white faces with one pip; each goes in face or back out as it comes. The lamp hangs above the table, to the right and in front, so the cards that lean towards it are bright and the others are in shade, and cards that turn on the way down catch it and lose it. On the wall behind, daylight from two windows falls as two slanted panes with the cross of the frame in each; they cross the wall in five minutes, half a crossing apart, and passing clouds dim them.
//
// Time. The hands set a card about every 0.4 seconds wherever one can go: the two of a pair, then the roof over two pairs. While they build a foot seldom slips, the likelier the more of the house stands; once the house is finished it stands some seconds, and the longer it stands the likelier it goes. The foot that slips is the lower of two, since the lower a foot the more cards press on it. The card that slipped falls, its partner falls with it, and every card that stood on them follows a few frames later, fluttering down onto the felt. The picture opens on a finished house, and a second and a half later a foot on the felt slips. After a fall the hands wait a moment and build again with the deck least seen in what still stands, so the house turns into a patchwork of decks, and the oldest fallen cards are swept off the front of the table.
//
// The device twin, card-house.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // the cards move 30 times a second
const MAXSLOT = 100; // eight storeys: 36 pairs and 28 roofs
const MAXF = 96; // loose cards: falling, lying or being swept
const X0 = 32 * 256, Y0 = 119 * 256; // where the table's centre falls on the panel, Q8
const YAW = 56, PITCH = 62; // the view, 1024ths of a turn
const GRAV = 22; // Q8 LEDs per tick per tick
// the backs, lit, one deck each
const DECK = [
  [204, 20, 34], [24, 58, 210], [14, 150, 70], [228, 166, 16], [128, 36, 200], [8, 150, 170], [218, 38, 118],
];
const ND = DECK.length;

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
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
// a / b truncated, for products past 32 bits (int64 in the twin)
const tdiv = (a, b) => Math.trunc(a / b);
// a >> n for products past 32 bits
const shr = (a, n) => Math.floor(a / (1 << n));

const CP = cosq(YAW), SP = sinq(YAW), CT = cosq(PITCH), ST = sinq(PITCH);
// towards the camera, the lamp, and halfway between, Q14
const VX = (SP * CT) >> 14, VY = ST, VZ = -((CP * CT) >> 14);
const unit = (x, y, z) => { const m = isqrt(x * x + y * y + z * z); return [((x << 14) / m) | 0, ((y << 14) / m) | 0, ((z << 14) / m) | 0]; };
const LD = unit(80, 150, -90);
const HD = unit(LD[0] + VX, LD[1] + VY, LD[2] + VZ);
// the lamp's sheen on a glossy card by the normal's dot with the half vector, Q8 by 64ths
const SPEC = new Int32Array(257);
for (let d = 0; d <= 256; d++) { const e = d - 200; SPEC[d] = e > 0 ? ((e * e * 90) / 3136) | 0 : 0; }

function newState() {
  const s = {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, n: 0, alpha: 57,
    L: 0, S: 0, P: 0, HS: 0,
    // the slots of the house
    kind: new Int8Array(MAXSLOT), sk: new Int8Array(MAXSLOT), sj: new Int8Array(MAXSLOT),
    st: new Int8Array(MAXSLOT), // 0 empty, 1 standing, 2 being set, 3 about to fall
    tm: new Int16Array(MAXSLOT), // ticks left to set or to fall
    col: new Int8Array(MAXSLOT), face: new Int8Array(MAXSLOT),
    jg: new Int16Array(MAXSLOT), jp: new Int16Array(MAXSLOT), jx: new Int16Array(MAXSLOT),
    pair: new Int8Array(MAXSLOT),
    ns: 0,
    // the slot's pose: foot corner and three angles (Q6 of 1024ths), recomputed from the plan
    hx: new Int32Array(MAXSLOT), hy: new Int32Array(MAXSLOT), hz: new Int32Array(MAXSLOT),
    hpsi: new Int32Array(MAXSLOT), hgam: new Int32Array(MAXSLOT),
    // loose cards
    fs: new Int8Array(MAXF), // 0 free, 1 falling, 2 lying, 3 swept, 4 settling
    fst: new Int8Array(MAXF), ftg: new Int32Array(MAXF), ftr: new Int32Array(MAXF),
    fx: new Int32Array(MAXF), fy: new Int32Array(MAXF), fz: new Int32Array(MAXF),
    vx: new Int32Array(MAXF), vy: new Int32Array(MAXF), vz: new Int32Array(MAXF),
    fpsi: new Int32Array(MAXF), fgam: new Int32Array(MAXF), frho: new Int32Array(MAXF),
    wpsi: new Int32Array(MAXF), wgam: new Int32Array(MAXF), wrho: new Int32Array(MAXF),
    fL: new Int32Array(MAXF), fS: new Int32Array(MAXF), fcol: new Int8Array(MAXF), fface: new Int8Array(MAXF),
    fseq: new Int32Array(MAXF), fph: new Int32Array(MAXF),
    seq: 0,
    deck: 0, phase: 0, wait: 0, slipT: 0, standT: 0, sweepT: 0, busy: 0,
    sun: 70318080, cq1: 0, cq2: 0, cq3: 0, felt0: H,
    BG: new Uint8Array(NPX * 3), FB: new Uint8Array(NPX * 3), ZB: new Int16Array(NPX),
  };
  background(s);
  return s;
}

// the room: a dark wall, the lamp's glow at the upper left, and the felt under the lamp
function background(s) {
  for (let y = 0; y < H; y++) {
    // where the table plane meets this row, how far back it is, Q8
    const zt = (((Y0 - (y * 256 + 128)) * 16384) / ST) | 0;
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      if (zt < 62 * 256 && zt > -60 * 256) {
        // felt: x on the table at this zr
        const xr = (x * 256 + 128 - X0);
        const tx = ((xr * CP) >> 14) - ((zt * SP) >> 14);
        const tz = ((xr * SP) >> 14) + ((zt * CP) >> 14);
        const dx = (tx + 6 * 256) >> 8, dz = (tz - 4 * 256) >> 8;
        const d2 = dx * dx + dz * dz;
        const pool = ((256 * 1400) / (1400 + d2)) | 0;
        const n = ((x * 7 + (y >> 1) * 13 + ((x >> 1) * (y >> 1) * 5)) & 7) - 3;
        let r = 10 + ((pool * 30) >> 8) + n, g = 52 + ((pool * 96) >> 8) + n * 2, b = 30 + ((pool * 44) >> 8) + n;
        // the far edge of the table: a dark wooden rim
        if (zt > 58 * 256) { r = 34; g = 20; b = 12; }
        if (y < s.felt0) s.felt0 = y;
        s.BG[q] = r < 0 ? 0 : r; s.BG[q + 1] = g; s.BG[q + 2] = b < 0 ? 0 : b;
      } else {
        // the wall, with the lamp's glow from above left
        const dx = x + 14, dy = y + 20;
        const d2 = dx * dx + dy * dy;
        const glow = ((256 * 900) / (900 + d2)) | 0;
        s.BG[q] = 4 + ((glow * 46) >> 8); s.BG[q + 1] = 3 + ((glow * 30) >> 8); s.BG[q + 2] = 2 + ((glow * 16) >> 8);
      }
    }
  }
}

// the daylight from two windows on the wall behind: slanted patches, each with the cross of its frame, that cross the wall in
// 300 seconds half a crossing apart, so one is always on it, sinking and rising a little, dimmed by passing clouds
function daylight(s) {
  const FB = s.FB;
  const f16 = (s.sun / 4578) | 0;
  const py = 16 * 256 + ((sinq(f16 >> 6) * 10 * 256) >> 14);
  let cl = 224 + ((sinq(s.cq1 >> 16) * 30 + sinq(s.cq2 >> 16) * 22 + sinq(s.cq3 >> 16) * 16) >> 14);
  cl = cl < 80 ? 80 : cl > 256 ? 256 : cl;
  for (let w = 0; w < 2; w++) {
    const fw = (f16 + w * 32768) & 65535;
    const px = 70 * 256 - (fw >> 1);
    const ww = (w === 0 ? 24 : 18) * 256, hh = (w === 0 ? 40 : 34) * 256;
    let y0 = py >> 8, y1 = (py + hh) >> 8;
    if (y0 < 0) y0 = 0;
    if (y1 > s.felt0 - 1) y1 = s.felt0 - 1;
    for (let y = y0; y <= y1; y++) {
      const v = y * 256 + 128 - py;
      if (v < 0 || v >= hh) continue;
      const sk = (v * 102) >> 8;
      for (let x = 0; x < W; x++) {
        const u = x * 256 + 128 - px - sk;
        if (u < 0 || u >= ww) continue;
        // the cross of the frame, its edges soft
        const du = u - (ww >> 1), dv = v - (hh >> 1);
        let m = du < 0 ? -du : du;
        const mv = dv < 0 ? -dv : dv;
        if (mv < m) m = mv;
        if (m < 96) continue;
        // a soft edge one LED wide, and the light fading towards the bottom of the pane
        let e = u;
        if (ww - u < e) e = ww - u;
        if (v < e) e = v;
        if (hh - v < e) e = hh - v;
        if (e > 256) e = 256;
        if (m < 224) e = (e * (m - 96)) >> 7;
        const fade = 256 - (((v >> 8) * 80 * 256) / hh | 0);
        const cov = (((e * cl) >> 8) * fade) >> 8;
        const q = (y * W + x) * 3;
        const r = FB[q] + ((156 * cov) >> 8), g = FB[q + 1] + ((142 * cov) >> 8), b = FB[q + 2] + ((116 * cov) >> 8);
        FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = b > 255 ? 255 : b;
      }
    }
  }
}

// the plan: card size, spacing and every slot's pose, from Lean, Storeys and the hand's errors
function plan(s) {
  const a = s.alpha, sa = sinq(a), ca = cosq(a), n = s.n;
  // P = L * (2 sin a + 0.06), the gap between pairs being 0.06 L; S = 0.71 L
  const pr = 2 * sa + 983; // Q14
  // the widest storey across the panel, and the house's height, fit 62 and 108 LEDs
  const wq = (((n - 1) * pr + 2 * sa) * CP >> 14) + ((11633 * SP) >> 14); // L-units * Q14
  const hq = (n * ca * CT >> 14) + ((11633 * ST) >> 14);
  let L = ((62 * 256 * 16384) / wq) | 0;
  const Lh = ((108 * 256 * 16384) / hq) | 0;
  if (Lh < L) L = Lh;
  if (L > 26 * 256) L = 26 * 256;
  s.L = L;
  s.S = (L * 11633) >> 14;
  s.P = (L * pr) >> 14;
  s.HS = (L * ca) >> 14;
  let i = 0;
  for (let k = 0; k < n; k++) {
    const m = n - k;
    for (let j = 0; j < m; j++) {
      for (let side = 0; side < 2; side++) { s.kind[i] = side; s.sk[i] = k; s.sj[i] = j; i++; }
    }
    for (let j = 0; j < m - 1; j++) { s.kind[i] = 2; s.sk[i] = k; s.sj[i] = j; i++; }
  }
  s.ns = i;
  pose(s);
}

function pose(s) {
  const a = s.alpha, sa = sinq(a), n = s.n, L = s.L, S = s.S, P = s.P, HS = s.HS;
  const half = (L * sa) >> 14;
  for (let i = 0; i < s.ns; i++) {
    const k = s.sk[i], j = s.sj[i], m = n - k;
    const ax = ((2 * j - (m - 1)) * P) >> 1; // the apex of pair j
    const by = k * (HS + 40);
    if (s.kind[i] === 2) {
      s.hx[i] = ax + s.jx[i]; s.hy[i] = by + HS + 20; s.hz[i] = -(S >> 1);
      s.hpsi[i] = s.jp[i]; s.hgam[i] = -256 * 64;
    } else {
      const sg = s.kind[i] === 0 ? -1 : 1;
      s.hx[i] = ax + sg * half + s.jx[i]; s.hy[i] = by; s.hz[i] = -(S >> 1);
      s.hpsi[i] = s.jp[i]; s.hgam[i] = sg * a * 64 + s.jg[i];
    }
  }
}

const slot = (s, kind, k, j) => {
  // slots are laid storey by storey: pairs (two each), then roofs
  let i = 0;
  for (let q = 0; q < k; q++) i += 3 * (s.n - q) - 1;
  return kind === 2 ? i + 2 * (s.n - k) + j : i + 2 * j + kind;
};
const up = (s, i) => s.st[i] === 1 || s.st[i] === 3;

// whether slot i may be set now
function canSet(s, i) {
  const k = s.sk[i], j = s.sj[i];
  if (s.kind[i] === 2) {
    for (let d = 0; d < 2; d++) for (let side = 0; side < 2; side++) if (s.st[slot(s, side, k, j + d)] !== 1) return false;
    return true;
  }
  if (s.kind[i] === 1 && s.st[slot(s, 0, k, j)] !== 1) return false;
  return k === 0 || s.st[slot(s, 2, k - 1, j)] === 1;
}

// whether a standing slot has lost what holds it up
function unheld(s, i) {
  const k = s.sk[i], j = s.sj[i];
  if (s.kind[i] === 2) {
    for (let d = 0; d < 2; d++) for (let side = 0; side < 2; side++) if (!up(s, slot(s, side, k, j + d))) return true;
    return false;
  }
  if (s.pair[i] && !up(s, slot(s, 1 - s.kind[i], k, j))) return true;
  return k > 0 && !up(s, slot(s, 2, k - 1, j));
}

function doom(s, i, t) {
  if (s.st[i] === 1) { s.st[i] = 3; s.tm[i] = t; }
}

// a slot's card lets go: it becomes a loose card falling from where it stood
function release(s, i) {
  let f = -1;
  for (let q = 0; q < MAXF; q++) if (s.fs[q] === 0) { f = q; break; }
  if (f < 0) {
    // no room: the oldest lying card goes
    let best = -1, bs = 0;
    for (let q = 0; q < MAXF; q++) if (s.fs[q] === 2 && (best < 0 || s.fseq[q] - bs < 0)) { best = q; bs = s.fseq[q]; }
    f = best < 0 ? 0 : best;
  }
  s.fs[f] = 1;
  s.fx[f] = s.hx[i]; s.fy[f] = s.hy[i]; s.fz[f] = s.hz[i];
  s.fpsi[f] = s.hpsi[i]; s.fgam[f] = s.hgam[i]; s.frho[f] = 0;
  s.fL[f] = s.L; s.fS[f] = s.S; s.fcol[f] = s.col[i]; s.fface[f] = s.face[i];
  // it falls away from the house's middle and towards the front
  const out = s.hx[i] > 0 ? 1 : s.hx[i] < 0 ? -1 : (rnd32() & 1 ? 1 : -1);
  s.vx[f] = out * (20 + rndi(70));
  s.vy[f] = 10 + rndi(30);
  s.vz[f] = -(10 + rndi(60));
  s.wpsi[f] = rndi(1200) - 600;
  s.wgam[f] = (s.kind[i] === 2 ? 1 : out) * (500 + rndi(1300));
  s.wrho[f] = rndi(1600) - 800;
  s.fph[f] = rndi(1024);
  s.st[i] = 0; s.pair[i] = 0;
  // a falling card can knock its neighbours' feet out, the more so the worse the grip
  const g = (s.k3 + 256) >> 1;
  if (s.kind[i] < 2) {
    for (let d = -1; d <= 1; d += 2) {
      const j = s.sj[i] + d;
      if (j < 0 || j >= s.n - s.sk[i]) continue;
      if (rndi(256) < ((256 - g) * (256 - g) * 240) >> 16) {
        const side = rnd32() & 1;
        const t = 2 + rndi(6);
        doom(s, slot(s, side, s.sk[i], j), t);
      }
    }
  }
}

// the lowest corner of a loose card above the felt, Q8
function lowest(s, f) {
  const L = s.fL[f], S = s.fS[f];
  const ps = s.fpsi[f] >> 6, gm = s.fgam[f] >> 6, rh = s.frho[f] >> 6;
  const e1y = (L * cosq(gm)) >> 14;
  const e2y = (((S * sinq(rh)) >> 14) * sinq(gm)) >> 14;
  let lo = 0;
  if (e1y < lo) lo = e1y;
  if (e2y < lo) lo = e2y;
  if (e1y + e2y < lo) lo = e1y + e2y;
  return s.fy[f] + lo;
}

function tick(s) {
  const g = (s.k3 + 256) >> 1, hand = (s.k4 + 256) >> 1;
  // the cards that are about to fall
  let pending = 0;
  for (let i = 0; i < s.ns; i++) {
    if (s.st[i] === 3) {
      pending = 1;
      if (--s.tm[i] <= 0) release(s, i);
    }
  }
  for (let i = 0; i < s.ns; i++) if (s.st[i] === 1 && unheld(s, i)) { doom(s, i, 2 + rndi(6)); pending = 1; }
  // a card being set
  if (s.busy >= 0 && s.busy < s.ns && s.st[s.busy] === 2) {
    if (--s.tm[s.busy] <= 0) {
      const i = s.busy;
      s.st[i] = 1;
      const mate = slot(s, 0, s.sk[i], s.sj[i]);
      if (s.kind[i] === 1 && s.st[mate] === 1) { s.pair[i] = 1; s.pair[mate] = 1; }
      s.busy = -1;
      s.wait = 3 + (s.kind[i] === 2 ? 5 : 0);
      // a shaking hand now and then knocks the house
      if (rndi(4096) < ((256 - hand) * 70) >> 8) {
        const c = rndi(s.ns);
        if (s.st[c] === 1 && s.kind[c] < 2) doom(s, c, 6);
      }
    }
  } else s.busy = -1;
  if (pending) s.phase = 1;
  else if (s.phase === 1) {
    // the fall is over: wait, then build again with the deck least seen in what still stands, never the one just used
    s.phase = 2; s.wait = 36 + rndi(30);
    const cnt = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < s.ns; i++) if (s.st[i] === 1) cnt[s.col[i]]++;
    cnt[s.deck] += 1000;
    const r0 = rndi(ND);
    let best = 0, bc = 0x7fffffff;
    for (let q = 0; q < ND; q++) { const d = (r0 + q) % ND; if (cnt[d] < bc) { best = d; bc = cnt[d]; } }
    s.deck = best;
  }
  if (s.wait > 0) s.wait--;
  else if (!pending && s.busy < 0) {
    // the hands take any place a card can go now, not always the leftmost
    let nset = 0;
    for (let i = 0; i < s.ns; i++) if (s.st[i] === 0 && canSet(s, i)) nset++;
    let pickN = nset > 0 ? rndi(nset) : -1;
    for (let i = 0; i < s.ns; i++) {
      if (s.st[i] === 0 && canSet(s, i) && pickN-- === 0) {
        s.st[i] = 2; s.tm[i] = 11; s.busy = i; s.pair[i] = 0;
        s.col[i] = s.deck; s.face[i] = rndi(6); if (s.face[i] > 2) s.face[i] = 0;
        const sh = 256 - hand;
        s.jg[i] = ((rndi(2 * 1280 + 1) - 1280) * sh) >> 8;
        s.jp[i] = ((rndi(2 * 1920 + 1) - 1920) * sh) >> 8;
        s.jx[i] = ((rndi(2 * 280 + 1) - 280) * sh) >> 8;
        s.phase = 0;
        pose(s);
        break;
      }
    }
  }
  // a foot slips now and then. While the hands are building, seldom, and the more of the house stands the likelier;
  // once it is finished and the hands are off it, the longer it stands the likelier. The wider the lean and the worse the grip, the sooner.
  let upc = 0;
  for (let i = 0; i < s.ns; i++) if (s.st[i] === 1) upc++;
  if (upc === s.ns) s.standT++;
  else s.standT = 0;
  const rate = ((s.alpha - 13) * (384 - g)) >> 8;
  const fill = ((upc << 8) / s.ns) | 0;
  const thr = s.standT > 0 ? s.standT * rate * 27 : (fill * fill * rate) >> 7;
  const slip = rnd32() >>> 8 < thr;
  // the first slip, when the picture opens, is a foot on the felt
  const first = s.slipT > 0 && --s.slipT === 0;
  if (slip || first) {
    // the lower of two standing feet: the lower a foot, the more cards press on it
    const span = first ? 2 * s.n : s.ns;
    let pick = -1;
    for (let t = 0; t < 2; t++) {
      const c0 = rndi(span);
      for (let q = 0; q < span; q++) {
        const c = (c0 + q) % span;
        if (s.st[c] === 1 && s.kind[c] < 2) {
          if (pick < 0 || s.sk[c] < s.sk[pick]) pick = c;
          break;
        }
      }
    }
    if (pick >= 0) doom(s, pick, 1);
  }
  // loose cards
  for (let f = 0; f < MAXF; f++) {
    if (s.fs[f] === 1) {
      // falling: gravity, a flutter that slows it like paper, and a tumble
      s.vy[f] -= GRAV;
      if (s.vy[f] < -300) s.vy[f] = -300;
      s.fph[f] = (s.fph[f] + 37) & 1023;
      s.fx[f] += s.vx[f] + ((sinq(s.fph[f]) * 24) >> 14);
      s.fy[f] += s.vy[f];
      s.fz[f] += s.vz[f];
      s.fpsi[f] += s.wpsi[f]; s.fgam[f] += s.wgam[f]; s.frho[f] += s.wrho[f];
      if (lowest(s, f) <= 0) {
        // it touches the felt and settles flat over six ticks, whichever way up it was turning, sliding a little
        s.fs[f] = 4; s.fst[f] = 6;
        const gm = ((s.fgam[f] >> 6) + 4096) & 1023;
        let d = ((gm < 512 ? 256 : 768) * 64 - s.fgam[f]) & 65535;
        if (d >= 32768) d -= 65536;
        s.ftg[f] = s.fgam[f] + d;
        const rh = ((s.frho[f] >> 6) + 4096) & 1023;
        let e = ((rh < 256 || rh >= 768 ? 0 : 512) * 64 - s.frho[f]) & 65535;
        if (e >= 32768) e -= 65536;
        s.ftr[f] = s.frho[f] + e;
        s.vx[f] >>= 1; s.vy[f] = 0; s.vz[f] >>= 1;
      }
    } else if (s.fs[f] === 4) {
      const n = s.fst[f];
      s.fgam[f] += ((s.ftg[f] - s.fgam[f]) / n) | 0;
      s.frho[f] += ((s.ftr[f] - s.frho[f]) / n) | 0;
      s.fx[f] += s.vx[f]; s.fz[f] += s.vz[f];
      s.fy[f] -= lowest(s, f);
      if (--s.fst[f] <= 0) {
        s.fs[f] = 2; s.fy[f] = 0; s.fseq[f] = s.seq++;
        s.vx[f] = 0; s.vz[f] = 0;
      }
    } else if (s.fs[f] === 3) {
      s.fz[f] -= 120;
      if (s.fz[f] < -90 * 256) s.fs[f] = 0;
    }
  }
  // the oldest lying card is swept off the front of the table now and then
  if (--s.sweepT <= 0) {
    let best = -1, bs = 0, nl = 0;
    for (let f = 0; f < MAXF; f++) if (s.fs[f] === 2) { nl++; if (best < 0 || s.fseq[f] - bs < 0) { best = f; bs = s.fseq[f]; } }
    if (best >= 0 && nl > 14) s.fs[best] = 3;
    s.sweepT = nl > 40 ? 8 : nl > 26 ? 30 : 90;
  }
}

function startHouse(s, full) {
  for (let i = 0; i < MAXSLOT; i++) { s.st[i] = 0; s.pair[i] = 0; s.jg[i] = 0; s.jp[i] = 0; s.jx[i] = 0; }
  plan(s);
  if (full) {
    const hand = (s.k4 + 256) >> 1, sh = 256 - hand;
    for (let i = 0; i < s.ns; i++) {
      s.st[i] = 1; s.col[i] = s.deck; s.face[i] = rndi(6); if (s.face[i] > 2) s.face[i] = 0;
      s.jg[i] = ((rndi(2 * 1280 + 1) - 1280) * sh) >> 8;
      s.jp[i] = ((rndi(2 * 1920 + 1) - 1920) * sh) >> 8;
      s.jx[i] = ((rndi(2 * 280 + 1) - 280) * sh) >> 8;
      if (s.kind[i] < 2) s.pair[i] = 1;
    }
    pose(s);
  }
  s.busy = -1;
}

// ---- drawing ----

// one card: foot corner (x, y, z) Q8, angles Q6 of 1024ths, size Q8; colour and face; which pass
function card(s, x, y, z, psi, gam, rho, L, S, colI, face, lying, dim) {
  const ps = psi >> 6, gm = gam >> 6, rh = rho >> 6;
  const sp = sinq(ps), cp = cosq(ps), sg = sinq(gm), cg = cosq(gm), sr = sinq(rh), cr = cosq(rh);
  // unit long axis a and short axis b, Q14
  const ax = -((sg * cp) >> 14), ay = cg, az = (sg * sp) >> 14;
  const t1 = (sr * cg) >> 14;
  const bx = ((t1 * cp) >> 14) + ((cr * sp) >> 14), by = (sr * sg) >> 14, bz = -((t1 * sp) >> 14) + ((cr * cp) >> 14);
  const e1x = (L * ax) >> 14, e1y = (L * ay) >> 14, e1z = (L * az) >> 14;
  const e2x = (S * bx) >> 14, e2y = (S * by) >> 14, e2z = (S * bz) >> 14;
  // project the three corners: screen Q8 and depth Q7
  const pr = (px, py, pz, o) => {
    const xr = ((px * CP) >> 14) + ((pz * SP) >> 14);
    const zr = ((pz * CP) >> 14) - ((px * SP) >> 14);
    o[0] = X0 + xr; o[1] = Y0 - (((py * CT) >> 14) + ((zr * ST) >> 14)); o[2] = (((zr * CT) >> 14) - ((py * ST) >> 14)) >> 1;
  };
  const p0 = [0, 0, 0], p1 = [0, 0, 0], p2 = [0, 0, 0];
  pr(x, y, z, p0); pr(x + e1x, y + e1y, z + e1z, p1); pr(x + e2x, y + e2y, z + e2z, p2);
  // Q4 screen vectors
  const ox = p0[0] >> 4, oy = p0[1] >> 4;
  const Ax = (p1[0] >> 4) - ox, Ay = (p1[1] >> 4) - oy, Bx = (p2[0] >> 4) - ox, By = (p2[1] >> 4) - oy;
  const det = Ax * By - Ay * Bx;
  if (det > -48 && det < 48) return;
  // U along the long side, V across, Q12, linear in the pixel: U = Uc + Ux x + Uy y
  const Ux = tdiv(By * 16 * 4096, det), Uy = tdiv(-Bx * 16 * 4096, det);
  const Uc = tdiv(((8 - ox) * By - (8 - oy) * Bx) * 4096, det);
  const Vx = tdiv(-Ay * 16 * 4096, det), Vy = tdiv(Ax * 16 * 4096, det);
  const Vc = tdiv((Ax * (8 - oy) - Ay * (8 - ox)) * 4096, det);
  const d1 = p1[2] - p0[2], d2 = p2[2] - p0[2];
  const Zx = shr(Ux * d1 + Vx * d2, 12), Zy = shr(Uy * d1 + Vy * d2, 12);
  const Zc = p0[2] + shr(Uc * d1 + Vc * d2, 12);
  // the box
  let xa = p0[0], xb = p0[0], ya = p0[1], yb = p0[1];
  const cx = [p1[0], p2[0], p1[0] + p2[0] - p0[0]], cy = [p1[1], p2[1], p1[1] + p2[1] - p0[1]];
  for (let q = 0; q < 3; q++) { if (cx[q] < xa) xa = cx[q]; if (cx[q] > xb) xb = cx[q]; if (cy[q] < ya) ya = cy[q]; if (cy[q] > yb) yb = cy[q]; }
  let x0 = xa >> 8, x1 = (xb >> 8) + 1, y0 = ya >> 8, y1 = (yb >> 8) + 1;
  if (x0 < 0) x0 = 0; if (x1 > W - 1) x1 = W - 1; if (y0 < 0) y0 = 0; if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  // light: the normal a x b, which side faces us, the lamp on that side and its sheen
  const nx = ((ay * bz) >> 14) - ((az * by) >> 14), ny = ((az * bx) >> 14) - ((ax * bz) >> 14), nz = ((ax * by) >> 14) - ((ay * bx) >> 14);
  const vd = ((nx * VX) >> 14) + ((ny * VY) >> 14) + ((nz * VZ) >> 14);
  const sd = vd >= 0 ? 1 : -1;
  const ld = sd * (((nx * LD[0]) >> 14) + ((ny * LD[1]) >> 14) + ((nz * LD[2]) >> 14));
  const hd = sd * (((nx * HD[0]) >> 14) + ((ny * HD[1]) >> 14) + ((nz * HD[2]) >> 14));
  // the fallen cards lie low in the house's shade, dim 160, and settle into it from 256
  const br = ((110 + (ld > 0 ? (ld * 190) >> 14 : 0)) * dim) >> 8;
  const spec = ((SPEC[hd > 0 ? hd >> 6 : 0] * (dim - 160)) / 96) | 0;
  // which side shows: the face is the card's front when face is 1
  const showFace = (sd > 0) === (face > 0);
  // the colours of the regions: rim, field, oval or pip
  const rim = [240, 236, 226];
  let fr, fg, fb, or, og, ob;
  if (showFace) {
    fr = 236; fg = 232; fb = 222;
    if (face === 2) { or = 24; og = 22; ob = 30; } else { or = 214; og = 22; ob = 36; }
  } else {
    const c = DECK[colI];
    fr = c[0]; fg = c[1]; fb = c[2];
    or = (c[0] * 5 + 765) >> 3; og = (c[1] * 5 + 765) >> 3; ob = (c[2] * 5 + 765) >> 3;
  }
  const lit = (v) => { const o = ((v * br) >> 8) + spec; return o > 255 ? 255 : o; };
  const R0 = lit(rim[0]), G0 = lit(rim[1]), B0 = lit(rim[2]);
  const R1 = lit(fr), G1 = lit(fg), B1 = lit(fb);
  const R2 = lit(or), G2 = lit(og), B2 = lit(ob);
  // the rim is 0.7 LED wide, so in U and V a share of 4096 by the card's size
  const ru = tdiv(4096 * 180, L), rv = tdiv(4096 * 180, S);
  const FB = s.FB, ZB = s.ZB;
  for (let py = y0; py <= y1; py++) {
    let U = Uc + Uy * py + Ux * x0, V = Vc + Vy * py + Vx * x0, Z = Zc + Zy * py + Zx * x0;
    for (let px = x0; px <= x1; px++, U += Ux, V += Vx, Z += Zx) {
      if (U < 0 || U >= 4096 || V < 0 || V >= 4096) continue;
      const p = py * W + px;
      if (lying ? Z > ZB[p] + 3 : Z >= ZB[p]) continue;
      ZB[p] = Z;
      const q = p * 3;
      if (U < ru || U >= 4096 - ru || V < rv || V >= 4096 - rv) { FB[q] = R0; FB[q + 1] = G0; FB[q + 2] = B0; continue; }
      const du = (U - 2048) >> 4, dv = (V - 2048) >> 4;
      // the oval on a back, the pip on a face
      const inner = showFace ? (du < 0 ? -du : du) * 3 + (dv < 0 ? -dv : dv) * 4 < 260 : du * du * 3 + dv * dv * 5 < 5000;
      if (inner) { FB[q] = R2; FB[q + 1] = G2; FB[q + 2] = B2; }
      else { FB[q] = R1; FB[q + 1] = G1; FB[q + 2] = B1; }
    }
  }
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
  const n = 4 + ((s.k2 + 128) >> 8);
  const alpha = 43 + ((s.k1 * 20) >> 8);
  if (!s.init) {
    s.init = 1;
    s.n = n; s.alpha = alpha;
    s.deck = rndi(ND);
    startHouse(s, 1);
    // a few cards from earlier falls lie on the felt
    for (let c = 0; c < 9; c++) {
      const f = c;
      s.fs[f] = 2; s.fx[f] = (rndi(60) - 30) * 256; s.fz[f] = -(4 + rndi(26)) * 256; s.fy[f] = 0;
      s.fpsi[f] = rndi(1024) * 64; s.fgam[f] = 256 * 64; s.frho[f] = (rndi(2) * 512) * 64;
      s.fL[f] = s.L; s.fS[f] = s.S; s.fcol[f] = rndi(ND); s.fface[f] = rndi(6); if (s.fface[f] > 2) s.fface[f] = 0; s.fseq[f] = s.seq++;
    }
    // the picture opens on a finished house, and a second and a half later a foot slips
    s.slipT = 45;
    s.sweepT = 90;
  }
  if (n !== s.n) {
    // a new size: the whole house comes down and the hands start again
    for (let i = 0; i < s.ns; i++) if (s.st[i] === 1 || s.st[i] === 3) release(s, i);
    s.n = n;
    startHouse(s, 0);
    s.phase = 1;
  }
  if (alpha !== s.alpha) { s.alpha = alpha; plan(s); }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
  // the daylight crosses in 300 seconds; clouds pass at 13.4, 9.6 and 6.1 seconds
  s.sun = (s.sun + us) % 300000000;
  s.cq1 = (s.cq1 + us * 5) & 67108863;
  s.cq2 = (s.cq2 + us * 7) & 67108863;
  s.cq3 = (s.cq3 + us * 11) & 67108863;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB, ZB = s.ZB, BG = s.BG;
  for (let i = 0; i < NPX * 3; i++) FB[i] = BG[i];
  daylight(s);
  ZB.fill(32767);
  // the cards lying on the felt, oldest first so the newer lie on top
  let last = -1;
  for (;;) {
    let best = -1, bs = 0;
    for (let f = 0; f < MAXF; f++) {
      if (s.fs[f] !== 2 && s.fs[f] !== 3) continue;
      if (last >= 0 && s.fseq[f] - last <= 0) continue;
      if (best < 0 || s.fseq[f] - bs < 0) { best = f; bs = s.fseq[f]; }
    }
    if (best < 0) break;
    last = bs;
    card(s, s.fx[best], 0, s.fz[best], s.fpsi[best], s.fgam[best], s.frho[best], s.fL[best], s.fS[best], s.fcol[best], s.fface[best], 1, 160);
  }
  // the house, and the card in the hand
  for (let i = 0; i < s.ns; i++) {
    if (s.st[i] === 1 || s.st[i] === 3) card(s, s.hx[i], s.hy[i], s.hz[i], s.hpsi[i], s.hgam[i], 0, s.L, s.S, s.col[i], s.face[i], 0, 256);
    else if (s.st[i] === 2) {
      // it comes down from above and to the right, turning into place
      const e = s.tm[i] * 23; // 0 placed .. 252 far
      const e2 = (e * e) >> 8;
      card(s, s.hx[i] + e2 * 8, s.hy[i] + e2 * 34, s.hz[i] - e2 * 4, s.hpsi[i] + e * 8, s.hgam[i] - e * 20, 0, s.L, s.S, s.col[i], s.face[i], 0, 256);
    }
  }
  for (let f = 0; f < MAXF; f++) {
    if (s.fs[f] === 1 || s.fs[f] === 4) {
      const dim = s.fs[f] === 4 ? 256 - (6 - s.fst[f]) * 16 : 256;
      card(s, s.fx[f], s.fy[f], s.fz[f], s.fpsi[f], s.fgam[f], s.frho[f], s.fL[f], s.fS[f], s.fcol[f], s.fface[f], 0, dim);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
