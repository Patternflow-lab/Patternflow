// ===== Patternflow pattern =====
// Title:   Threshold
// Family:  beadcurtain
// Idea:    A bamboo bead curtain hangs in a doorway with a picture printed on the fronts of its beads, and something nobody can see walks through it now and then. It shows only as the gap it opens: a grown person's head and shoulders, a child, a cat at the floor, two people side by side. The strands are pushed aside round it, and where it rubs past them they turn on their threads, so the picture breaks into stripes of bare bamboo. Then the strands swing back, knock together and slowly turn the picture to the front again, while cloud shadows from a window to the side go over the curtain.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 476. The strands are position-based dynamics chains (Müller, Heidelberger, Hennix and Ratcliff, 2007) on a Verlet step (Jakobsen, 2001), in whole numbers.
// Round:   476
// ===============================
// @matrix 64x128
// @knobs Visitor=-1..1, Strands=0..4, Haste=-1..1, Weight=-1..1
//
// Knob 1: Visitor. Who comes through. At -1 a cat, a narrow gap at the floor, though the strands it pushes aside still lean away all the way from the rail; at -0.5 mostly a child; at the opening a grown person, head and shoulders and a long gap to the floor; from 0.5 often someone who parts the strands with both hands first; at 1 mostly two people side by side.
// Knob 2: Strands. How many strands hang from the rail: 8 at 0, 14 at the opening 2 and 20 at 4. Sparse, each strand swings on its own and the picture is a few lines of colour; dense, the strands touch and a push travels sideways through them.
// Knob 3: Haste. How fast people come through and how soon the next one follows. At -1 slowly, two and a half seconds each way, and the strands are eased aside and hardly swing, with three to nineteen seconds of stillness between; at the opening three quarters of a second each way and one to five seconds between; at 1 a quarter of a second, the strands flung wide and spun round, and the next one through before they settle.
// Knob 4: Weight. How heavy the beads are against the air. At -1 light: the strands are still again in under a second and stop turning almost at once. At 1 heavy: they swing for several seconds, knocking into each other long after the visitor has gone, and turn back and forth past the picture before they stop.
//
// What the picture is. Strands of bamboo beads hang from a rail along the top edge, each bead a tube two LEDs across and three long, end to end with the next, lit from the left with a glint at its upper left. Their fronts are printed so that the curtain at rest shows one picture: a deep blue top, a rose middle and an amber foot, with a pale gold disc and a ring round it low in the middle. Their backs are bare bamboo. Behind the curtain is the next room, lit low from the middle, and the light there grows and fades and goes warm or cool. Sun from a window to the side falls on the beads through clouds, so soft shadows a few dozen LEDs across drift over the curtain on a wind that veers. Every few seconds someone comes through. The strands are pushed out of their outline, bunch beside it and slide off it as it leaves, then swing back across the gap and hit each other, and every hard knock flashes on both beads.
// The model. Places are 1024ths of an LED and there are 60 steps a second. Each bead is a point on a Verlet step that keeps a share of its speed set by Weight; each thread link is held at three LEDs by two sweeps a step, worked from the squares of its length with no square root; a bead inside a visitor's outline, a head circle over a tall capsule that widens as they come into the curtain and narrows as they leave, is moved out to its edge; and beads on neighbouring strands are held 2.4 LEDs apart. Each strand also has one angle, how far its foot has turned, and a bead partway down has turned that share of it because the thread is held at the rail. A push sideways on a bead turns its strand by the push times how far down the bead is, the twist pulls it back like a slow pendulum of about four seconds a swing, and the thread's grip stops it once it turns slowly, so a strand often stops a little turned and creeps back to the front over the next half minute. The cloud shadows are two layers of value noise, cells of 32 and 16 LEDs, carried along by the wind. The first update runs a second and a half before the first frame, and the first visitor comes in just before it.
// What is not exact. The curtain is flat: strands move in its plane only, so neighbours can never pass in front of each other, and the visitor is a cross-section that widens and narrows rather than a body walking through. A whole strand turns as one, the same share at each bead, where a real thread twists unevenly along its length.

const W = 64;
const H = 128;
const NP = W * H;
const MAXS = 20; // strands at most
const NB = 43; // beads a strand, the first one on the rail
const MAXN = MAXS * NB;
const TICK = 16667; // microseconds a step, 60 steps a second
const BKR = 92; // the bare bamboo
const BKG = 64;
const BKB = 38;
const PRE = 90; // steps run before the first frame
const U = 1024; // places are 1024ths of an LED
const SP = 3 * U; // a thread link
const BD = 2458; // beads on neighbouring strands are held this far apart, 2.4 LEDs
const BD2 = BD * BD;
const BD2S = BD2 >> 10;
const SP2 = (SP * SP) >> 10;
const BR = 1200; // how far a bead's middle keeps out of a visitor
const GRAV = 104; // 1024ths of an LED a step a step
const VMAX = 3600; // the most a bead moves in a step
const TK = 8; // a push of a bead aside turns its strand by the push times the bead's place down it over 2^TK
const KT = 53; // the thread's twist pulls a strand back round, 65536ths of the turn left a step a step: 4 s a swing
const GRIP = 26; // and its grip stops a strand turning slower than this, 65536ths of a turn a step

// a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers so every copy builds the same
const QS = new Int32Array(1025);
for (let t = 0; t <= 1024; t++) {
  const z = t * 64;
  const z2 = Math.floor((z * z) / 65536);
  let p = 11;
  p = 307 - Math.floor((p * z2) / 65536);
  p = 5223 - Math.floor((p * z2) / 65536);
  p = 42334 - Math.floor((p * z2) / 65536);
  p = 102944 - Math.floor((p * z2) / 65536);
  QS[t] = Math.min(16384, Math.floor((Math.floor((p * z) / 65536) * 16384 + 32768) / 65536));
}
// sine of an angle in 65536ths of a turn, 16384ths
function sn(a) {
  a &= 65535;
  const q = a >> 14;
  const i = (a & 16383) >> 4;
  if (q === 0) return QS[i];
  if (q === 1) return QS[1024 - i];
  if (q === 2) return -QS[i];
  return -QS[1024 - i];
}
// the floor of the square root, for 0 <= n < 2^31
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >>> 1) + b;
    } else r >>>= 1;
    b >>>= 2;
  }
  return r;
}
// a / b rounded toward zero, as C does
const dv = (a, b) => (a / b) | 0;
// v / 2^n rounded toward zero, so a push to the left is as big as the same push to the right
const sr = (v, n) => (v >= 0 ? v >> n : -(-v >> n));
// 2 to the power y/4096 times b
function pow2(b, y) {
  const e = y >> 12;
  const f = y - (e << 12);
  const fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

// one bead drawn on the 3 by 3 LEDs round the one its middle is in, for its middle at 64 places in that LED
// (8 by 8): how much of each LED it covers, how bright its face is there and how much of its glint
const KC = new Uint8Array(64 * 9);
const KS = new Uint8Array(64 * 9);
const KG = new Uint8Array(64 * 9);
for (let qy = 0; qy < 8; qy++) {
  for (let qx = 0; qx < 8; qx++) {
    for (let j = 0; j < 9; j++) {
      // from the bead's middle to this LED's middle, 256ths of an LED
      const dx = ((j % 3) - 1) * 256 + 128 - qx * 32 - 16;
      const dy = (dv(j, 3) - 1) * 256 + 128 - qy * 32 - 16;
      // a bamboo tube two LEDs across and three long, so the beads of a strand touch end to end
      const ey = dv(dy * 2, 3);
      const r = isqrt(dx * dx + ey * ey);
      let c = (256 - r) * 8;
      c = c < 0 ? 0 : c > 255 ? 255 : c;
      // lit from the window on the left like a tube, brightest a quarter of the way in, darker at its ends
      const sx = dx + 70;
      let s = 255 - dv(sx * sx * 3, 2048) - dv(dy * dy, 2048);
      s = s < 70 ? 70 : s;
      // and a glint high on the lit side
      const gx = dx + 70;
      const gy = dy + 150;
      const rg = isqrt(gx * gx + gy * gy);
      let g = 150 - rg;
      g = g < 0 ? 0 : g;
      g = dv(g * g, 88);
      g = g > 255 ? 255 : g;
      const k = (qy * 8 + qx) * 9 + j;
      KC[k] = c;
      KS[k] = s;
      KG[k] = g;
    }
  }
}
// the room behind the curtain, lit low from the middle: a row's own colour and how much of the glow it gets,
// and how much a column gets
const BGR = new Uint8Array(H);
const BGG = new Uint8Array(H);
const BGB = new Uint8Array(H);
const GLY = new Uint8Array(H);
const GLX = new Uint8Array(W); // by the distance from the glow's middle
for (let y = 0; y < H; y++) {
  BGR[y] = 2 + ((y * 3) >> 7);
  BGG[y] = 4 + ((y * 4) >> 7);
  BGB[y] = 7 + ((y * 3) >> 7);
  const d = y > 92 ? y - 92 : 92 - y;
  GLY[y] = d >= 80 ? 0 : dv((80 - d) * (80 - d), 26);
}
for (let d = 0; d < W; d++) GLX[d] = d < 32 ? 255 - ((d * d * 255) >> 10) : 0;

// a value from 0 to 255 for a corner of the cloud lattice, which repeats every 256 cells each way
function hv(ix, iy, salt) {
  let h = (Math.imul(ix & 255, 374761393) + Math.imul(iy & 255, 668265263) + salt) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}
// smooth value noise at a place given in 256ths of a cell, 0 to 255
function vn(u, v, salt) {
  const ix = u >> 8;
  const iy = v >> 8;
  const fx = u & 255;
  const fy = v & 255;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hv(ix, iy, salt);
  const b = hv(ix + 1, iy, salt);
  const c = hv(ix, iy + 1, salt);
  const d = hv(ix + 1, iy + 1, salt);
  const top = a + (((b - a) * sx) >> 8);
  const bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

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

// beads: place and last place (1024ths of an LED), colour, and the flash after a knock
const PX = new Int32Array(MAXN);
const PY = new Int32Array(MAXN);
const OX = new Int32Array(MAXN);
const OY = new Int32Array(MAXN);
const CR = new Uint8Array(MAXN);
const CG = new Uint8Array(MAXN);
const CB = new Uint8Array(MAXN);
const FL = new Int32Array(MAXN);
// how far each strand's foot has turned, 65536ths of a turn and not wrapped, and how fast it turns; the thread
// is held at the rail, so a bead partway down has turned that part of the way
const SA = new Int32Array(MAXS);
const SV = new Int32Array(MAXS);
const RX = new Int32Array(MAXS); // each strand's place on the rail
// how far left and right each strand reaches this step, a quarter of an LED wider than its beads, so the sweeps
// pass over the strands nothing can touch
const LO = new Int32Array(MAXS);
const HI = new Int32Array(MAXS);
// the visitors, up to two at once: where they start and end across, their head and their shoulders
const VX0 = new Int32Array(2);
const VX1 = new Int32Array(2);
const VHY = new Int32Array(2);
const VHR = new Int32Array(2);
const VTOP = new Int32Array(2);
const VBR = new Int32Array(2);
// the outlines this step: discs (no top) and tall capsules (a top), 1024ths of an LED
const CX = new Int32Array(4);
const CY = new Int32Array(4);
const CRAD = new Int32Array(4);
const CTOP = new Int32Array(4);
// the sun on the curtain at every eighth LED each way, 9 by 17, worked out once a frame
const LG = new Int32Array(9 * 17);
// the draft this step: a part for each strand and a part for each height
const DS = new Int32Array(MAXS);
const DK = new Int32Array(NB);
// the frame
const FR = new Uint8Array(NP);
const FG = new Uint8Array(NP);
const FB = new Uint8Array(NP);

function newState() {
  return {
    seed: 1,
    k1: 0,
    k2: 2048,
    k3: 0,
    k4: 245,
    ns: 0,
    // the visit: steps to wait, steps into it, and how long each part takes
    wait: 0,
    vt: 0,
    vin: 0,
    vhold: 0,
    vout: 0,
    vhand: 0,
    vback: 0,
    nv: 0,
    hands: 0,
    pace: 4096,
    // the draft
    d1: 0,
    d2: 0,
    // the clouds over the window: where each layer has got to (65536ths of an LED, wrapped where the lattice
    // repeats), the wind's heading and where it is turning to
    c1x: 0,
    c1y: 0,
    c2x: 0,
    c2y: 0,
    wa: 0,
    wt: 0,
    ww: 0,
    // the light in the room behind: how bright, where across and how warm, and where each is going
    gb: 180 << 8,
    gx: 32 << 8,
    gh: 0,
    gtb: 180 << 8,
    gtx: 32 << 8,
    gth: 0,
    gw: 0,
    steps: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 1024)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the picture strung into the curtain, at a place given in LEDs
function paint(x, y, out) {
  // a deep blue top, a rose middle and an amber foot
  let r;
  let g;
  let b;
  if (y < 64) {
    r = 50 + ((126 * y) >> 6);
    g = 40 + ((14 * y) >> 6);
    b = 190 - ((60 * y) >> 6);
  } else {
    const w = y - 64;
    r = 176 + ((70 * w) >> 6);
    g = 54 + ((96 * w) >> 6);
    b = 130 - ((96 * w) >> 6);
  }
  // a pale gold disc low in the middle and a ring round it, in half LEDs
  const dx = (x - 32) * 2;
  const dy = (y - 83) * 2;
  const d = isqrt(dx * dx + dy * dy);
  let disc = (42 - d) * 32;
  disc = disc < 0 ? 0 : disc > 256 ? 256 : disc;
  let ring = 48 - (d > 54 ? d - 54 : 54 - d) * 12;
  ring = ring < 0 ? 0 : ring;
  r += (((250 - r) * disc) >> 8) + ((240 * ring) >> 8);
  g += (((206 - g) * disc) >> 8) + ((120 * ring) >> 8);
  b += (((130 - b) * disc) >> 8) + ((200 * ring) >> 8);
  out[0] = r > 255 ? 255 : r;
  out[1] = g > 255 ? 255 : g;
  out[2] = b > 255 ? 255 : b;
}

// hang ns strands straight down from the rail and colour their beads
function lay(st, ns) {
  st.ns = ns;
  const c = [0, 0, 0];
  for (let s = 0; s < ns; s++) {
    RX[s] = dv((2 * s + 1) * 64 * U, 2 * ns);
    SA[s] = 0;
    SV[s] = 0;
    for (let k = 0; k < NB; k++) {
      const i = s * NB + k;
      PX[i] = RX[s];
      PY[i] = U + k * SP;
      OX[i] = PX[i];
      OY[i] = PY[i];
      FL[i] = 0;
      paint(RX[s] >> 10, PY[i] >> 10, c);
      CR[i] = c[0];
      CG[i] = c[1];
      CB[i] = c[2];
    }
  }
}

// a new visitor: who, along which path, how fast
function startVisit(st) {
  // Visitor, give or take a little
  const u = st.k1 + rndInt(st, 2400) - 1200;
  st.hands = 0;
  st.nv = 1;
  let scale = 256; // a grown person
  let low = 0;
  if (u < -2600) low = 1; // a cat
  else if (u < -900) scale = 170; // a child
  else if (u >= 3300) st.nv = 2; // two people
  else if (u >= 1800) st.hands = 1; // hands first
  const cx = 14 * U + rndInt(st, 36 * U);
  for (let v = 0; v < st.nv; v++) {
    const off = st.nv === 2 ? (v === 0 ? -12 * U : 12 * U) : 0;
    VX0[v] = cx + off;
    VX1[v] = cx + off + rndInt(st, 20 * U) - 10 * U;
    if (low) {
      VHR[v] = 0;
      VHY[v] = 0;
      VTOP[v] = 108 * U;
      VBR[v] = 8 * U;
    } else {
      const s = st.nv === 2 && v === 1 ? scale - 20 : scale;
      VHR[v] = (5 * U * s) >> 8;
      VHY[v] = 128 * U - ((98 * U * s) >> 8);
      VTOP[v] = VHY[v] + ((16 * U * s) >> 8);
      VBR[v] = (10 * U * s) >> 8;
    }
  }
  // Haste: steps to come in, to be in the curtain and to leave
  const pace = pow2(4096, -st.k3 * 2); // four times as long at -1, a quarter at 1
  st.pace = pace;
  st.vin = 8 + ((36 * pace) >> 12);
  st.vhold = 6 + (((20 + rndInt(st, 100)) * pace) >> 12);
  st.vout = 8 + ((36 * pace) >> 12);
  st.vhand = st.hands ? 10 + ((30 * pace) >> 12) : 0;
  // now and then the visitor thinks better of it halfway and backs out
  st.vback = rndInt(st, 10) === 0 ? 1 : 0;
  st.vt = 0;
}

// the visitors' outlines this step
function outlines(st) {
  if (st.wait > 0) return 0;
  let n = 0;
  const vt = st.vt - st.vhand;
  const total = st.vin + st.vhold + st.vout;
  let e; // how far into the curtain, 256ths
  if (vt < 0) e = 0;
  else if (st.vback) e = vt < st.vin ? dv(vt * 150, st.vin) : vt < 2 * st.vin ? dv((2 * st.vin - vt) * 150, st.vin) : 0;
  else if (vt < st.vin) e = dv(vt * 256, st.vin);
  else if (vt < st.vin + st.vhold) e = 256;
  else if (vt < total) e = dv((total - vt) * 256, st.vout);
  else e = 0;
  const span = st.vhand + total;
  for (let v = 0; v < st.nv; v++) {
    const x = VX0[v] + dv((VX1[v] - VX0[v]) * st.vt, span);
    if (e > 0) {
      CX[n] = x;
      CY[n] = 0;
      CTOP[n] = VTOP[v];
      CRAD[n] = (VBR[v] * e) >> 8;
      n++;
      if (VHR[v] > 0) {
        CX[n] = x;
        CY[n] = VHY[v];
        CTOP[n] = -1;
        CRAD[n] = (VHR[v] * e) >> 8;
        n++;
      }
    }
  }
  // hands part the strands at chest height before the body comes, and drop as it does
  if (st.hands && st.vt < st.vhand + st.vin) {
    const h = st.vt < st.vhand ? 256 : 256 - dv((st.vt - st.vhand) * 256, st.vin);
    const spread = st.vt < st.vhand ? dv(st.vt * (VBR[0] + 6 * U), st.vhand) : VBR[0] + 6 * U;
    const y = VTOP[0] + 14 * U;
    for (let side = -1; side <= 1; side += 2) {
      CX[n] = VX0[0] + side * spread;
      CY[n] = y;
      CTOP[n] = -1;
      CRAD[n] = (3500 * h) >> 8;
      n++;
    }
  }
  return n;
}

function step(st) {
  const want = 8 + ((st.k2 * 3) >> 10);
  if (want !== st.ns) lay(st, want);
  const ns = st.ns;
  st.steps++;
  // the visit
  if (st.wait > 0) {
    if (--st.wait === 0) startVisit(st);
  } else {
    st.vt++;
    const total = st.vhand + (st.vback ? 2 * st.vin : st.vin + st.vhold + st.vout);
    // and Haste sets how soon the next one comes, as it sets their walk
    if (st.vt > total) st.wait = 20 + (((40 + rndInt(st, 240)) * st.pace) >> 12);
  }
  const nc = outlines(st);
  // Weight: how much of its speed a bead keeps a step, 0.961 at -1, 0.990 at the opening, 0.998 at 1
  const keep = 4096 - pow2(40, -st.k4 * 2);
  st.d1 = (st.d1 + 23) & 65535;
  st.d2 = (st.d2 + 37) & 65535;
  // the wind veers now and then, and the clouds go over on it, the higher layer faster and a little across
  if (--st.ww <= 0) {
    st.wt = st.wa + rndInt(st, 24576) - 12288;
    st.ww = 360 + rndInt(st, 540);
  }
  st.wa += sr(st.wt - st.wa, 8);
  st.c1x = (st.c1x + ((sn(st.wa + 16384) * 1300) >> 14)) & 536870911;
  st.c1y = (st.c1y + ((sn(st.wa) * 1300) >> 14)) & 536870911;
  st.c2x = (st.c2x + ((sn(st.wa + 22000) * 1900) >> 14)) & 268435455;
  st.c2y = (st.c2y + ((sn(st.wa + 5616) * 1900) >> 14)) & 268435455;
  // cloud goes over the window in the room behind, and the light there changes
  if (--st.gw <= 0) {
    st.gtb = 64 + rndInt(st, 192) << 8;
    st.gtx = 14 + rndInt(st, 37) << 8;
    st.gth = rndInt(st, 256) << 8;
    st.gw = 180 + rndInt(st, 360);
  }
  st.gb += sr(st.gtb - st.gb, 8);
  st.gx += sr(st.gtx - st.gx, 8);
  st.gh += sr(st.gth - st.gh, 8);
  // move every bead on by what it keeps of its speed, gravity and the draft; the draft is under one step of
  // place a step, so it is added by a dither that averages out to it
  const sd = st.steps * 9973;
  for (let s = 0; s < ns; s++) DS[s] = sn(st.d1 + s * 2300);
  for (let k = 1; k < NB; k++) DK[k] = sn(st.d2 - k * 1300);
  for (let s = 0; s < ns; s++) {
    let lo = RX[s];
    let hi = RX[s];
    for (let k = 1; k < NB; k++) {
      const i = s * NB + k;
      let vx = sr((PX[i] - OX[i]) * keep, 12);
      let vy = sr((PY[i] - OY[i]) * keep, 12);
      const f = (DS[s] + DK[k]) * 4;
      vx += (f + ((i * 40503 + sd) & 65535)) >> 16;
      vy += GRAV;
      if (vx > VMAX) vx = VMAX;
      if (vx < -VMAX) vx = -VMAX;
      if (vy > VMAX) vy = VMAX;
      if (vy < -VMAX) vy = -VMAX;
      OX[i] = PX[i];
      OY[i] = PY[i];
      PX[i] += vx;
      PY[i] += vy;
      if (PX[i] < lo) lo = PX[i];
      if (PX[i] > hi) hi = PX[i];
      if (FL[i] > 0) FL[i] = (FL[i] * 15) >> 4;
    }
    LO[s] = lo - 256;
    HI[s] = hi + 256;
  }
  for (let it = 0; it < 2; it++) {
    // each thread link back to three LEDs, top down
    for (let s = 0; s < ns; s++) {
      const base = s * NB;
      for (let k = 1; k < NB; k++) {
        const a = base + k - 1;
        const b = a + 1;
        let dx = PX[b] - PX[a];
        let dy = PY[b] - PY[a];
        if (dx > 30000) dx = 30000;
        if (dx < -30000) dx = -30000;
        if (dy > 30000) dy = 30000;
        if (dy < -30000) dy = -30000;
        // 4096ths of the link to take up, (d - SP) / d, from the squares alone: (d² - SP²) / (d² + SP²) is the
        // same at the rest length and stays below one however far the link is pulled
        const dd = (dx * dx + dy * dy) >> 10;
        const m = dv((dd - SP2) << 8, (dd + SP2) >> 4);
        if (k === 1) {
          PX[b] -= sr(dx * m, 12);
          PY[b] -= sr(dy * m, 12);
        } else {
          const hx = sr(dx * m, 13);
          const hy = sr(dy * m, 13);
          PX[a] += hx;
          PY[a] += hy;
          PX[b] -= hx;
          PY[b] -= hy;
        }
      }
    }
    // out of the visitors' outlines
    for (let c = 0; c < nc; c++) {
      if (CRAD[c] < 256) continue;
      const rr = CRAD[c] + BR;
      const cx = CX[c];
      for (let s = 0; s < ns; s++) {
        if (HI[s] <= cx - rr || LO[s] >= cx + rr) continue;
        const base = s * NB;
        for (let k = 1; k < NB; k++) {
          const i = base + k;
          const dx = PX[i] - cx;
          if (dx >= rr || dx <= -rr) continue;
          let cy = CY[c];
          if (CTOP[c] >= 0) cy = PY[i] < CTOP[c] ? CTOP[c] : PY[i];
          const dy = PY[i] - cy;
          if (dy >= rr || dy <= -rr) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          if (d2 === 0) {
            PX[i] += (i & 1) === 0 ? rr : -rr;
            continue;
          }
          // out towards the edge, (rr - d) / d by the squares as for the links
          const dd = d2 >> 10;
          const r2 = (rr * rr) >> 10;
          const m = dv((r2 - dd) << 8, (r2 + dd) >> 4);
          const mx = sr(dx * m, 12);
          PX[i] += mx;
          PY[i] += sr(dy * m, 12);
          // the body rubs past the bead and turns its strand, one way on its left and the other on its right
          SV[s] += (mx * k) >> TK;
        }
      }
    }
    // beads on neighbouring strands keep apart, and a hard knock flashes
    for (let s = 0; s + 1 < ns; s++) {
      if (LO[s + 1] - HI[s] >= BD) continue;
      const base = s * NB;
      const nb = base + NB;
      for (let k = 1; k < NB; k++) {
        const a = base + k;
        const q0 = k > 1 ? k - 1 : 1;
        const q1 = k < NB - 1 ? k + 1 : NB - 1;
        for (let q = q0; q <= q1; q++) {
          const b = nb + q;
          const dx = PX[b] - PX[a];
          if (dx >= BD || dx <= -BD) continue;
          const dy = PY[b] - PY[a];
          if (dy >= BD || dy <= -BD) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= BD2) continue;
          if (d2 === 0) {
            PX[a] -= 512;
            PX[b] += 512;
            continue;
          }
          if (it === 0) {
            // how fast they close, 1024ths of an LED a step, taking them as just touching
            const rv = dv((PX[a] - OX[a] - PX[b] + OX[b]) * dx + (PY[a] - OY[a] - PY[b] + OY[b]) * dy, BD);
            if (rv > 120) {
              const f = rv * 6 > 4096 ? 4096 : rv * 6;
              if (f > FL[a]) FL[a] = f;
              if (f > FL[b]) FL[b] = f;
            }
          }
          const dd = d2 >> 10;
          const m = dv((BD2S - dd) << 7, (BD2S + dd) >> 4);
          const hx = sr(dx * m, 12);
          const hy = sr(dy * m, 12);
          PX[a] -= hx;
          PY[a] -= hy;
          PX[b] += hx;
          PY[b] += hy;
        }
      }
    }
  }
  twist(st);
}

// each strand turns back on its thread like a slow pendulum, and the thread's grip holds it still once the
// turn left in it is small
function twist(st) {
  const tc = pow2(160, -st.k4 * 2); // Weight: how much of its turning a strand loses a step, 4096ths
  for (let s = 0; s < st.ns; s++) {
    let v = SV[s] - ((SA[s] * KT) >> 16);
    if (v > GRIP) v -= GRIP;
    else if (v < -GRIP) v += GRIP;
    else {
      // held still, the thread creeps back all the same
      v = 0;
      SA[s] -= sr(SA[s], 10);
    }
    v -= sr(v * tc, 12);
    if (v > 6000) v = 6000;
    if (v < -6000) v = -6000;
    SV[s] = v;
    SA[s] += v;
    if (SA[s] > 4194304) SA[s] = 4194304;
    if (SA[s] < -4194304) SA[s] = -4194304;
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.d1 = rndInt(st, 65536);
  st.d2 = rndInt(st, 65536);
  st.c1x = next(st) & 536870911;
  st.c1y = next(st) & 536870911;
  st.c2x = next(st) & 268435455;
  st.c2y = next(st) & 268435455;
  st.wa = rndInt(st, 65536);
  st.wt = st.wa;
  // the first visitor is on the way
  st.wait = PRE - 15;
  for (let k = 0; k < PRE; k++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // the room behind, its light between cool and warm
  const gb = st.gb >> 8;
  const gh = st.gh >> 8;
  const gr = ((20 + ((70 * gh) >> 8)) * gb) >> 8;
  const gg = ((72 - ((18 * gh) >> 8)) * gb) >> 8;
  const gbl = ((84 - ((64 * gh) >> 8)) * gb) >> 8;
  const gc = st.gx >> 8;
  // the glow changes by under a level an LED, so it is worked out once for each two by two LEDs
  for (let y = 0; y < H; y += 2) {
    const gy = GLY[y];
    const row = y * W;
    for (let x = 0; x < W; x += 2) {
      const gl = gy * GLX[x > gc ? x - gc : gc - x];
      const r = BGR[y] + ((gr * gl) >> 16);
      const g = BGG[y] + ((gg * gl) >> 16);
      const b = BGB[y] + ((gbl * gl) >> 16);
      const p = row + x;
      FR[p] = r;
      FR[p + 1] = r;
      FR[p + W] = r;
      FR[p + W + 1] = r;
      FG[p] = g;
      FG[p + 1] = g;
      FG[p + W] = g;
      FG[p + W + 1] = g;
      FB[p] = b;
      FB[p + 1] = b;
      FB[p + W] = b;
      FB[p + W + 1] = b;
    }
  }
  // the rail
  for (let x = 0; x < W; x++) {
    FR[x] = 70;
    FG[x] = 52;
    FB[x] = 34;
    FR[W + x] = 30;
    FG[W + x] = 22;
    FB[W + x] = 16;
  }
  // its rings
  for (let s = 0; s < st.ns; s++) {
    const x = RX[s] >> 10;
    FR[W + x] = 150;
    FG[W + x] = 120;
    FB[W + x] = 80;
  }
  // sun through a window to the side, and the shadows of the clouds going over it: cells of 32 and 16 LEDs
  const o1x = st.c1x >> 8;
  const o1y = st.c1y >> 8;
  const o2x = st.c2x >> 8;
  const o2y = st.c2y >> 8;
  for (let gy = 0; gy < 17; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const bx = gx * 2048;
      const by = gy * 2048;
      const n = (vn((bx + o1x) >> 5, (by + o1y) >> 5, 0) * 5 + vn((bx + o2x) >> 4, (by + o2y) >> 4, 77777) * 3) >> 3;
      const l = (n - 110) * 4;
      LG[gy * 9 + gx] = 136 + (l < 0 ? 0 : l > 120 ? 120 : l);
    }
  }
  const ns = st.ns;
  for (let s = 0; s < ns; s++) {
    for (let k = 1; k < NB; k++) {
      const i = s * NB + k;
      const cx = PX[i];
      const cy = PY[i];
      // the sun here, from the four grid points round the bead
      let u = cx >> 7;
      let v = cy >> 7;
      u = u < 0 ? 0 : u > 511 ? 511 : u;
      v = v < 0 ? 0 : v > 1023 ? 1023 : v;
      const gi = (v >> 6) * 9 + (u >> 6);
      const fu = u & 63;
      const fv = v & 63;
      const top = LG[gi] + (((LG[gi + 1] - LG[gi]) * fu) >> 6);
      const bot = LG[gi + 9] + (((LG[gi + 10] - LG[gi + 9]) * fu) >> 6);
      const L = top + (((bot - top) * fv) >> 6);
      // the picture is printed on the bead's front; turned away it shows the bare bamboo
      const f = (16384 + sn(dv(SA[s] * k, NB - 1) + 16384)) >> 7;
      const br = ((BKR + (((CR[i] - BKR) * f) >> 8)) * L) >> 8;
      const bg = ((BKG + (((CG[i] - BKG) * f) >> 8)) * L) >> 8;
      const bb = ((BKB + (((CB[i] - BKB) * f) >> 8)) * L) >> 8;
      // a knock lights the glint
      let gs = 110 + (FL[i] >> 4);
      gs = (gs * L) >> 8;
      const x0 = (cx >> 10) - 1;
      const y0 = (cy >> 10) - 1;
      const q = (((cy & 1023) >> 7) * 8 + ((cx & 1023) >> 7)) * 9;
      for (let j = 0; j < 9; j++) {
        const x = x0 + (j % 3);
        const y = y0 + dv(j, 3);
        if (x < 0 || x >= W || y < 2 || y >= H) continue;
        const c = KC[q + j];
        if (c === 0) continue;
        const sh = KS[q + j];
        const gl = (KG[q + j] * gs) >> 8;
        let r = ((br * sh) >> 8) + gl;
        let g = ((bg * sh) >> 8) + gl;
        let b = ((bb * sh) >> 8) + gl;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const p = y * W + x;
        FR[p] = FR[p] + (((r - FR[p]) * c) >> 8);
        FG[p] = FG[p] + (((g - FG[p]) * c) >> 8);
        FB[p] = FB[p] + (((b - FB[p]) * c) >> 8);
      }
    }
  }
  for (let p = 0; p < NP; p++) display.setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
}
