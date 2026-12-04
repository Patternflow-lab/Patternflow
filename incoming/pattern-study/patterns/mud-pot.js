// ===== Patternflow pattern =====
// Title:   Mud Pot
// Family:  mudpot
// Idea:    Seen from above, a geothermal mud pot of grey, ochre and rust-stained clay is a height field lit low from one side, where gas bubbles swell into smooth domes in one to three seconds, crack and collapse into craters whose single dull ring spreads and dies, push up a short Worthington jet, throw clots that leave small craters of their own, and break the dry crust wherever they rise.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: mud pots of the Yellowstone and Rotorua geothermal fields; the Worthington jet of a collapsing cavity (A. M. Worthington, 1908, year from memory); height-field shading with a warm key light and a cool fill, a standard rendering technique; the drawing original, pattern round 339
// Round:   339
// ===============================
// @matrix 64x128
// @knobs Body=-1..1, Vents=1..8, Crust=-0.5..1, Spatter=0..0.2
//
// Knob 1: Body. How thick the mud is. At -1 it is thin: bubbles of 6 LED radius swell in under a second and burst into a crater that fills in 1.5 s, a ring of two or three crests runs out, and up to ten clots fly. At 0, the opening, the domes are 10 LED in radius and take 2 s. At 1 it is stiff: domes of 14 LED stand for 3 s, collapse bluntly, shed one broad ring that crawls out over 3.3 s, and throw six heavy clots at most. Body also sets how lumpy the clay lies between bursts and how mottled it is with damp and dry.
// Knob 2: Vents. How many of eight fixed vents are open, one to eight. Each one open takes a twentieth off the radius of every bubble and shortens the wait between the small ones that simmer, so a crowd of vents is a boil of smaller bubbles. At 1 the one vent swells and bursts again and again in the same place; at 2, the opening, two alternate; at 8 the whole panel is in turn, the domes two thirds of their size, and rings from neighbours cross.
// Knob 3: Crust. How much of the surface has dried to a pale plate. At -0.5 the whole pot is wet mud; at 0, the opening, a third of it is crust; at 1 the plates cover nearly all of it. A ring dies on crust, a bubble can swell only where the crust is open, and each burst breaks the crust round it, which then creeps back over six to eight seconds.
// Knob 4: Spatter. How many clots a burst throws and how far. At 0 there are domes, craters and rings only. At 0.06, the opening, two clots land within 12 LED. At 0.2 up to ten fly as far as 30 LED, and every one leaves a crater, a ring and a dark wet patch that dries over about eight seconds.
//
// The picture. A 64 by 128 height field in 64ths of an LED, rebuilt every frame. Each live event adds into the small box it covers (never more than 24 of them: 14 bubbles and 10 clots), then one pass reads the slope between neighbours and takes the colour from a lighting table, a warm key light low from the upper left and a cool fill from the lower right, and from an albedo table of grey, ochre, sulfur and rust clay that runs from wet (dark, glossy) to dry (pale, rough). Rings read an integer damped sine; no pass blurs the frame.
//
// The clocks. Every event counts microseconds as an integer, so the frame at 120 s is the same on both sides. The crust is a threshold on two value-noise textures that drift past each other, and a table built at load puts its edge where the share of crust asked for lies, whatever the textures show.
//
// The device twin, mud-pot.h, draws the same frames: tables built in setup(), integer arithmetic, one 32-bit draw per random number, esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const N = W * H;
const PW = 66; // the height field, in 64ths of an LED, carries a one-LED border on every side
const PH = 130;
const STEP_US = 33333;
const NB = 14; // bubbles, the big ones at the vents and the small ones that simmer round them
const ND = 10; // clots
const VSHR = 12; // each extra open vent takes 12/256 off a vent bubble's radius
const SIMV = 12; // and 12/256 off the wait between small bubbles
const BIGMAX = 14; // vent bubbles swelling or breaking at once
const BASE0 = 85; // how dry ordinary mud is, of 255
const DM0 = (BASE0 * 255) >> 8; // and the same with no damp on it
const EDGE_GAIN = 7;

// vents: where a bubble can rise, in the order Vents opens them
const VX = [20, 44, 46, 16, 30, 11, 53, 32];
const VY = [38, 90, 24, 102, 64, 68, 56, 120];

// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// whole-LED square root, and the radius in 16ths of an LED, both from the squared distance
const ISQ = new Uint8Array(1024);
const RT = new Uint16Array(1024);
for (let n = 0; n < 1024; n++) {
  ISQ[n] = isqrt(n);
  RT[n] = isqrt(n << 8);
}

// a dome, (1 - u)^1.5, u the squared radius over the squared edge, Q12
const DOME = new Int16Array(256);
// a crater: a bowl out to 0.7 of the table's radius and a raised rim at 0.84, Q12
const CRAT = new Int16Array(256);
// a jet's narrow cone, (1 - u)^3, Q12
const JETP = new Int16Array(256);
// a ring's envelope behind its front: in over the first eighth, then falling off, Q12
const ENV = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const v = 256 - i;
  DOME[i] = (v * isqrt(v << 8)) >> 4;
  JETP[i] = (v * v * v) >> 12;
  const rho = isqrt(i << 8);
  let c = 0;
  if (rho < 179) {
    const t = ((rho * 256) / 179) | 0;
    const w = 256 - ((t * t) >> 8);
    c = -((w * w) >> 4);
  }
  const dd = rho - 215;
  if (dd > -51 && dd < 51) {
    const q = 256 - (((dd * dd * 256) / 2601) | 0);
    c += (((q * q) >> 8) * 72) >> 4;
  }
  CRAT[i] = c;
  const a = (v * v) >> 8;
  const r = i < 30 ? ((i * 256) / 30) | 0 : 256;
  ENV[i] = (r * a) >> 4;
}

// ---- noise: tileable value noise on the panel, knots every C LED, built with integers ----
function hash3(a, b, c) {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16;
function octave(acc, C, seed, wt) {
  const cols = W / C;
  const rows = H / C;
  const lat = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) lat[gy * cols + gx] = hash3(gx, gy, seed) & 255;
  const step = 256 / C;
  for (let y = 0; y < H; y++) {
    const gy = (y / C) | 0;
    const sy = smooth((y % C) * step);
    const r0 = gy * cols;
    const r1 = ((gy + 1) % rows) * cols;
    for (let x = 0; x < W; x++) {
      const gx = (x / C) | 0;
      const sx = smooth((x % C) * step);
      const gx1 = (gx + 1) % cols;
      const a = lat[r0 + gx] + (((lat[r0 + gx1] - lat[r0 + gx]) * sx) >> 8);
      const b = lat[r1 + gx] + (((lat[r1 + gx1] - lat[r1 + gx]) * sx) >> 8);
      acc[y * W + x] += (a + (((b - a) * sy) >> 8)) * wt;
    }
  }
}
// spread the values evenly over 0..255
function equalize(out, acc) {
  const cnt = new Int32Array(256);
  for (let i = 0; i < N; i++) cnt[acc[i] >> 8]++;
  const cum = new Int32Array(256);
  let run = 0;
  for (let v = 0; v < 256; v++) {
    cum[v] = ((run + (cnt[v] >> 1)) * 256 / N) | 0;
    run += cnt[v];
  }
  for (let i = 0; i < N; i++) {
    const c = cum[acc[i] >> 8];
    out[i] = c > 255 ? 255 : c;
  }
}
const N1 = new Uint16Array(N); // low byte: crust noise, high byte: crack line
const N2 = new Uint8Array(N);
const TN = new Uint8Array(N);
const RN = new Uint8Array(N);
const RLF = new Int16Array(N); // low byte: coarse swell, high byte: fine ripple, both signed
{
  const acc = new Int32Array(N);
  octave(acc, 32, 11, 128);
  octave(acc, 16, 12, 85);
  octave(acc, 8, 13, 43);
  const n1 = new Uint8Array(N);
  equalize(n1, acc);
  // cracks: the thin lines where either of two smooth fields crosses its middle, so the crust breaks into plates
  acc.fill(0);
  octave(acc, 16, 51, 190);
  octave(acc, 8, 52, 66);
  const ka = new Uint8Array(N);
  equalize(ka, acc);
  acc.fill(0);
  octave(acc, 16, 53, 190);
  octave(acc, 8, 54, 66);
  const kb = new Uint8Array(N);
  equalize(kb, acc);
  for (let i = 0; i < N; i++) {
    const da = ka[i] > 128 ? ka[i] - 128 : 128 - ka[i];
    const db = kb[i] > 128 ? kb[i] - 128 : 128 - kb[i];
    const d = da < db ? da : db;
    let c = 255 - d * 14;
    c = c < 0 ? 0 : c;
    N1[i] = n1[i] | (c << 8);
  }
  acc.fill(0);
  octave(acc, 16, 21, 130);
  octave(acc, 8, 22, 90);
  octave(acc, 4, 23, 36);
  equalize(N2, acc);
  acc.fill(0);
  octave(acc, 32, 31, 150);
  octave(acc, 16, 32, 106);
  equalize(TN, acc);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) RN[y * W + x] = hash3(x, y, 77) & 255;
  // the mud's own slow undulation, centred on 0
  acc.fill(0);
  octave(acc, 32, 41, 140);
  octave(acc, 16, 42, 116);
  const coarse = new Int8Array(N);
  for (let i = 0; i < N; i++) coarse[i] = (acc[i] >> 8) - 128;
  acc.fill(0);
  octave(acc, 8, 43, 170);
  octave(acc, 16, 44, 86);
  for (let i = 0; i < N; i++) RLF[i] = (coarse[i] & 255) | (((acc[i] >> 8) - 128) << 8);
  // tint of each LED: 0 to 9 over most of the panel, sulfur and rust stains in the top fifth
  for (let i = 0; i < N; i++) {
    const v = TN[i];
    const t = v < 225 ? ((v * 10) / 225) | 0 : 10 + ((((v - 225) * 6) / 31) | 0);
    TN[i] = (t > 15 ? 15 : t) << 4;
  }
}
// where the crust begins for each share asked for: the threshold on (3 N1 + N2) / 4 above which that share of the panel lies
const THR = new Uint8Array(256);
{
  const cnt = new Int32Array(256);
  for (let i = 0; i < N; i++) cnt[(3 * (N1[i] & 255) + N2[i]) >> 2]++;
  // above[t] = LEDs with a value over t
  const above = new Int32Array(256);
  let run = 0;
  for (let t = 255; t >= 0; t--) {
    above[t] = run;
    run += cnt[t];
  }
  for (let c = 0; c < 256; c++) {
    const want = ((N * c) / 255) | 0;
    let t = 255;
    while (t > 0 && above[t - 1] <= want) t--;
    THR[c] = t;
  }
}

// ---- lighting: a table of the slope (the height step across two LED, in 64ths of an LED, halved) to light and glint ----
const LT = new Uint32Array(48 * 48);
{
  const AMB = [30, 30, 34], KW = [150, 132, 106], FC = [26, 32, 40];
  for (let gy = 0; gy < 48; gy++)
    for (let gx = 0; gx < 48; gx++) {
      const px = (gx - 24) * 4;
      const py = (gy - 24) * 4;
      const nrm = isqrt(65536 + px * px + py * py);
      // wrapped diffuse light: clay scatters, so a slope turned away from the key light goes dim, not black
      let key = ((((187 * px + 130 * py + 256 * 115) / nrm) | 0) + 40) * 256 / 296 | 0;
      if (key < 0) key = 0;
      let fill = ((((-154 * px - 128 * py + 256 * 159) / nrm) | 0) + 40) * 256 / 296 | 0;
      if (fill < 0) fill = 0;
      // the glint: where the slope tilts the surface to mirror the key light into the eye
      let d = ((80 * px + 57 * py + 256 * 236) / nrm) | 0;
      d = d < 0 ? 0 : d > 256 ? 256 : d;
      const d2 = (d * d) >> 8;
      const d4 = (d2 * d2) >> 8;
      const d8 = (d4 * d4) >> 8;
      const d16 = (d8 * d8) >> 8;
      const d32 = (d16 * d16) >> 8;
      let spec = (((d32 * d32) >> 8) * 110) >> 8;
      spec = spec > 255 ? 255 : spec;
      let L = 0;
      for (let c = 0; c < 3; c++) {
        let s = AMB[c] + ((key * KW[c]) >> 8) + ((fill * FC[c]) >> 8);
        s = s > 255 ? 255 : s;
        L |= s << (8 * c);
      }
      LT[gy * 48 + gx] = (L | (spec << 24)) >>> 0;
    }
}

// ---- albedo: tint (16 steps) by dryness (16 steps), and how much glint each dryness keeps ----
// tints 0 to 9 run from grey clay through warm grey to a pale sulfur ochre, 10 to 15 on to rust
const ALB = new Uint8Array(256 * 3);
const SW = new Uint8Array(256);
{
  const WET = [[94, 97, 100], [104, 101, 96], [112, 104, 88], [108, 90, 74], [98, 76, 66]];
  const DRY = [[204, 206, 206], [212, 208, 200], [214, 208, 190], [198, 176, 152], [172, 140, 124]];
  const AT = [0, 5, 9, 12, 15];
  for (let t = 0; t < 16; t++) {
    let seg = 0;
    while (seg < 3 && t >= AT[seg + 1]) seg++;
    const f = (((t - AT[seg]) * 256) / (AT[seg + 1] - AT[seg])) | 0;
    for (let q = 0; q < 16; q++) {
      // below 5 the clay is soaked and goes darker; above it dries towards the crust
      const d = q < 5 ? 0 : ((q - 5) * (q - 5) * 255 / 100) | 0;
      const k = q < 5 ? 140 + (((256 - 140) * q / 5) | 0) : 256;
      for (let c = 0; c < 3; c++) {
        const wet = WET[seg][c] + (((WET[seg + 1][c] - WET[seg][c]) * f) >> 8);
        const dry = DRY[seg][c] + (((DRY[seg + 1][c] - DRY[seg][c]) * f) >> 8);
        ALB[(t * 16 + q) * 3 + c] = ((wet + (((dry - wet) * d) >> 8)) * k) >> 8;
      }
    }
  }
  for (let a = 0; a < 256; a++) {
    const q = a & 15;
    SW[a] = q < 5 ? 230 - q * 6 : 200 - ((q - 5) * 18);
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a value between a (Body -1) and b (Body 1), Body in 64ths
const lerpQ = (a, b, q) => a + (((b - a) * q) >> 6);

function newState() {
  const bub = [];
  for (let i = 0; i < NB; i++) bub.push({ on: 0, mini: 0, g: 0, x: 0, y: 0, age: 0, Ts: 0, end: 0, R: 0, kx: 256, ky: 256, A: 0, Dc: 0, Tcol: 0, Tfill: 0, R0: 0, L: 0, Tr: 0, lamK: 0, lw: 0, Ar: 0, Hj: 0, rj: 0, Tj0: 0, Tju: 0 });
  const drp = [];
  for (let i = 0; i < ND; i++) drp.push({ on: 0, x0: 0, y0: 0, x1: 0, y1: 0, age: 0, Tf: 0, rd: 0, Tdf: 0, Trd: 0 });
  return {
    ready: 0, hc: 0, ac: 0, af: 0, bq: 32, nv: 2, c8: 85, sp: 19,
    H: new Int16Array(PW * PH), Wt: new Uint8Array(N), CR: new Uint8Array(N), AI: new Uint8Array(N),
    ux: new Int32Array(64), uy: new Int32Array(64),
    vWait: new Int32Array(8), simWait: 0, bub, drp,
    stepAcc: 0, steps: 0, c1x: 0, c1y: 0x3c6ef372, c2x: 0x510e527f, c2y: 0x9b05688c, c3x: 0x1f83d9ab, c3y: 0x5be0cd19,
  };
}

// ---- events ----

// a bubble starts to swell at (x, y): a big one at a vent or a small one that simmers beside it
function launch(st, mini, x, y) {
  let slot = -1;
  for (let i = 0; i < NB; i++)
    if (!st.bub[i].on) {
      slot = i;
      break;
    }
  if (slot < 0) return -1;
  const b = st.bub[slot];
  const bq = st.bq;
  const rA = rnd32();
  const rB = rnd32();
  b.mini = mini;
  b.x = x;
  b.y = y;
  const fT = 205 + (((rB >>> 24) * 112) >> 8);
  const an = ((rB >>> 16) & 255) - 128;
  let R, lam;
  if (mini) {
    const fR = 180 + (((rA >>> 24) * 152) >> 8);
    R = (lerpQ(44, 76, bq) * fR) >> 8;
    b.Ts = (lerpQ(380000, 850000, bq) * fT) >> 8;
    b.Tcol = lerpQ(70000, 180000, bq);
    b.Tfill = lerpQ(700000, 1500000, bq);
    b.L = lerpQ(64, 88, bq);
    b.Tr = lerpQ(800000, 1500000, bq);
    lam = lerpQ(40, 64, bq);
    b.lw = (lam * lerpQ(400, 256, bq)) >> 8;
    b.Hj = 0;
    b.rj = 16;
    b.Tj0 = 0;
    b.Tju = 100000;
  } else {
    const fR = 205 + (((rA >>> 24) * 102) >> 8);
    R = (lerpQ(96, 232, bq) * fR) >> 8;
    if (R > 252) R = 252;
    R = (R * (256 - (st.nv - 1) * VSHR)) >> 8; // more vents, smaller bubbles
    b.Ts = (lerpQ(900000, 3000000, bq) * fT) >> 8;
    b.Tcol = lerpQ(130000, 520000, bq);
    b.Tfill = lerpQ(1500000, 3600000, bq);
    b.L = lerpQ(180, 200, bq);
    b.Tr = lerpQ(1700000, 3300000, bq);
    lam = lerpQ(72, 136, bq);
    b.lw = (lam * lerpQ(600, 270, bq)) >> 8;
    b.Hj = lerpQ(220, 110, bq);
    b.rj = lerpQ(30, 62, bq);
    b.Tj0 = (b.Tcol * 3) >> 2;
    b.Tju = lerpQ(170000, 330000, bq);
  }
  b.R = R;
  b.kx = 256 + ((an * 38) >> 7);
  b.ky = 512 - b.kx;
  b.A = (R * 280) >> 8;
  b.Dc = (R * 225) >> 8;
  b.R0 = (R * 205) >> 8;
  b.lamK = ((1024 << 12) / lam) | 0;
  b.Ar = (lam * 49) >> 8;
  let tail = b.Tcol + b.Tfill;
  if (b.Tr > tail) tail = b.Tr;
  if (b.Hj > 0 && b.Tj0 + 2 * b.Tju > tail) tail = b.Tj0 + 2 * b.Tju;
  b.end = b.Ts + tail;
  b.g = rB & 0xffff;
  b.age = 0;
  b.on = 1;
  return slot;
}

function startVent(st, v) {
  if (st.CR[VY[v] * W + VX[v]] >= 150) {
    st.vWait[v] = 250000;
    return;
  }
  let big = 0;
  for (let i = 0; i < NB; i++) if (st.bub[i].on && !st.bub[i].mini) big++;
  if (big >= BIGMAX) {
    st.vWait[v] = 150000;
    return;
  }
  const r = rnd32();
  const slot = launch(st, 0, VX[v] + (((r >>> 8) & 255) % 5) - 2, VY[v] + (((r >>> 16) & 255) % 5) - 2);
  if (slot < 0) {
    st.vWait[v] = 100000;
    return;
  }
  // the next one rises when this one has burst and a breath has passed
  st.vWait[v] = st.bub[slot].Ts + 300000 + st.bub[slot].g * 14;
}

// a small bubble somewhere round an open vent
function simmer(st) {
  const r = rnd32();
  const v = (r >>> 29) % st.nv;
  const x = VX[v] + ((((r >>> 8) & 255) * 41) >> 8) - 20;
  const y = VY[v] + ((((r >>> 16) & 255) * 41) >> 8) - 20;
  st.simWait = ((lerpQ(110000, 360000, st.bq) + (r & 255) * 1000) * (256 - (st.nv - 1) * SIMV)) >> 8;
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  if (st.CR[y * W + x] >= 120) return;
  launch(st, 1, x, y);
}

// the bubble has burst: throw its clots
function burst(st, b) {
  const sp = st.sp;
  const bq = st.bq;
  const nd = b.mini ? 0 : (sp * lerpQ(10, 6, bq) + 32) >> 6;
  for (let k = 0; k < nd; k++) {
    const r1 = rnd32();
    const r2 = rnd32();
    let slot = -1;
    for (let i = 0; i < ND; i++)
      if (!st.drp[i].on) {
        slot = i;
        break;
      }
    if (slot < 0) continue;
    const d = st.drp[slot];
    const ang = r1 >>> 22;
    const frac = (r1 >>> 8) & 255;
    const dmax = ((96 + ((sp * 384) >> 6)) * lerpQ(256, 205, bq)) >> 8;
    const D = (dmax * (115 + ((frac * 141) >> 8))) >> 8;
    d.x0 = b.x * 16;
    d.y0 = b.y * 16;
    d.x1 = b.x * 16 + ((SIN[(ang + 256) & 1023] * D) >> 14);
    d.y1 = b.y * 16 + ((SIN[ang] * D) >> 14);
    d.Tf = 260000 + D * 1000;
    d.rd = (lerpQ(34, 58, bq) * (205 + (((r2 >>> 24) * 102) >> 8))) >> 8;
    d.Tdf = lerpQ(900000, 2200000, bq);
    d.Trd = lerpQ(800000, 1500000, bq);
    d.age = 0;
    d.on = 1;
  }
}

// the events move on by us microseconds
function step(st, us) {
  for (let v = 0; v < 8; v++) {
    if (v >= st.nv) continue;
    st.vWait[v] -= us;
    if (st.vWait[v] <= 0) startVent(st, v);
  }
  st.simWait -= us;
  if (st.simWait <= 0) simmer(st);
  for (let i = 0; i < NB; i++) {
    const b = st.bub[i];
    if (!b.on) continue;
    const prev = b.age;
    b.age += us;
    if (prev < b.Ts && b.age >= b.Ts) burst(st, b);
    if (b.age >= b.end) b.on = 0;
  }
  for (let i = 0; i < ND; i++) {
    const d = st.drp[i];
    if (!d.on) continue;
    d.age += us;
    let end = d.Tdf > d.Trd ? d.Tdf : d.Trd;
    if (d.age >= d.Tf + end) d.on = 0;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  for (let v = 0; v < 8; v++) st.vWait[v] = 100000 + ((rnd32() >>> 12) % 1000000);
  st.simWait = 200000;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let bq = Math.floor((kv[0] + 1) * 32 + 0.5);
  bq = bq < 0 ? 0 : bq > 64 ? 64 : bq;
  let nv = Math.floor(kv[1] + 0.5);
  nv = nv < 1 ? 1 : nv > 8 ? 8 : nv;
  let c8 = Math.floor((kv[2] + 0.5) * 170 + 0.5);
  c8 = c8 < 0 ? 0 : c8 > 255 ? 255 : c8;
  let sp = Math.floor(kv[3] * 320 + 0.5);
  sp = sp < 0 ? 0 : sp > 64 ? 64 : sp;
  st.ac = lerpQ(40, 700, bq);
  st.af = lerpQ(260, 0, bq);
  st.bq = bq;
  st.nv = nv;
  st.c8 = c8;
  st.sp = sp;

  if (!st.ready) {
    st.ready = 1;
    // eight seconds of the vents already going, with the patches they left
    // (the damp laid down at step i has lost 240 - i steps by the end, so it goes in already that much paler)
    for (let i = 0; i < 240; i++) {
      step(st, STEP_US);
      if ((i & 3) === 0) wetAll(st, 0, 240 - i);
    }
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  st.c1x = (st.c1x + Math.imul(us, 30)) >>> 0;
  st.c1y = (st.c1y + Math.imul(us, 20)) >>> 0;
  st.c2x = (st.c2x - Math.imul(us, 15)) >>> 0;
  st.c2y = (st.c2y + Math.imul(us, 9)) >>> 0;
  st.c3x = (st.c3x - Math.imul(us, 22)) >>> 0;
  st.c3y = (st.c3y + Math.imul(us, 12)) >>> 0;
  st.stepAcc += us;
  while (st.stepAcc >= STEP_US) {
    st.stepAcc -= STEP_US;
    st.steps++;
  }
  step(st, us);
}

// ---- drawing ----

// the squared edge distance over the radius, Q8, along one axis: entry k+K is LED k from the centre; kk/rsq is taken once, in Q12
function fillAxis(arr, K, frac, rsq, kk) {
  const m = ((kk << 12) / rsq) | 0;
  for (let k = -K; k <= K; k++) {
    const d = k * 16 - frac;
    arr[k + K] = (d * d * m) >> 12;
  }
}

// add amp times a profile into the field, over the box of half-width K round (cx, cy), gated by the crust
function stamp(st, cx, cy, K, tab, amp) {
  if (amp > -2 && amp < 2) return;
  const Hh = st.H;
  const CR = st.CR;
  const ux = st.ux;
  const uy = st.uy;
  const y0 = cy - K < 0 ? 0 : cy - K;
  const y1 = cy + K > H - 1 ? H - 1 : cy + K;
  const x0 = cx - K < 0 ? 0 : cx - K;
  const x1 = cx + K > W - 1 ? W - 1 : cx + K;
  for (let y = y0; y <= y1; y++) {
    const v = uy[y - cy + K];
    if (v >= 256) continue;
    const row = y * W;
    const hrow = (y + 1) * PW + 1;
    for (let x = x0; x <= x1; x++) {
      const u = ux[x - cx + K] + v;
      if (u >= 256) continue;
      let h = (amp * tab[u]) >> 12;
      h = (h * (256 - CR[row + x])) >> 8;
      Hh[hrow + x] += h;
    }
  }
}

// a ring whose front is at rf (16ths of an LED) and whose train of waves trails lw behind it
function stampRing(st, cx, cy, rf, lw, lamK, amp) {
  const Hh = st.H;
  const CR = st.CR;
  let ro = (rf >> 4) + 1;
  if (ro > 30) ro = 30;
  let ri = ((rf - lw) >> 4) - 1;
  if (ri < 0) ri = 0;
  const ro2 = ro * ro;
  const ri2 = ri * ri;
  const ilw = ((256 << 12) / lw) | 0;
  for (let dy = -ro; dy <= ro; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= H) continue;
    const dy2 = dy * dy;
    const xo = ISQ[ro2 - dy2];
    const xi = ri2 > dy2 ? ISQ[ri2 - dy2] : -1;
    const row = y * W;
    const hrow = (y + 1) * PW + 1;
    for (let dx = -xo; dx <= xo; dx++) {
      if (dx >= -xi && dx <= xi) {
        dx = xi;
        continue;
      }
      const x = cx + dx;
      if (x < 0 || x >= W) continue;
      const d = rf - RT[dx * dx + dy2];
      if (d < 0 || d >= lw) continue;
      const wv = (SIN[((d * lamK) >> 12) & 1023] * ENV[(d * ilw) >> 12]) >> 14;
      let h = (wv * amp) >> 12;
      h = (h * (256 - CR[row + x])) >> 8;
      Hh[hrow + x] += h;
    }
  }
}

// wet patch: the clay is dark and glossy where W is high; the smooth noise roughens its edge
function stampWet(st, cx, cy, rw, val, sub) {
  const Wt = st.Wt;
  const K = (rw >> 4) + 4;
  const K2 = K * K;
  const y0 = cy - K < 0 ? 0 : cy - K;
  const y1 = cy + K > H - 1 ? H - 1 : cy + K;
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const xo = ISQ[K2 - dy * dy];
    const x0 = cx - xo < 0 ? 0 : cx - xo;
    const x1 = cx + xo > W - 1 ? W - 1 : cx + xo;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const r2 = dx * dx + dy * dy;
      const i = y * W + x;
      let w = ((rw - RT[r2] + ((N2[i] - 128) >> 1)) * val) >> 6;
      if (w > val) w = val;
      w -= sub;
      if (w <= 0) continue;
      if (Wt[i] < w) Wt[i] = w;
    }
  }
}

const smoothstep = (m) => (m * m * (768 - 2 * m)) >> 16;

function wetBubbles(st, sub) {
  for (let i = 0; i < NB; i++) {
    const b = st.bub[i];
    if (!b.on) continue;
    let rw;
    if (b.age < b.Ts) {
      const s = ((b.age * 256) / b.Ts) | 0;
      const e = (s * s) >> 8;
      rw = (b.R * (77 + ((179 * e) >> 8))) >> 8;
    } else if (b.age < b.Ts + 1000000) rw = (b.R * 320) >> 8;
    else continue;
    stampWet(st, b.x, b.y, rw, 190, sub);
  }
  for (let i = 0; i < ND; i++) {
    const d = st.drp[i];
    if (!d.on || d.age < d.Tf || d.age >= d.Tf + 300000) continue;
    stampWet(st, (d.x1 + 8) >> 4, (d.y1 + 8) >> 4, ((d.rd * 384) >> 8) + 130, 255, sub);
  }
}

// the vents that are open are holes in the crust, and a burst breaks the crust round it
// hc counts frames: the vents are laid down every fourth, the bubbles and clots every second, and the damp loses a step a frame between. sub is how many steps old the damp laid down is already
function wetAll(st, hc, sub) {
  if (hc === 0) for (let v = 0; v < st.nv; v++) stampWet(st, VX[v], VY[v], 160, 196, sub);
  if ((hc & 1) === 0) wetBubbles(st, sub);
}

function addBubble(st, b) {
  const R = b.R;
  const Ka = ((R * 290) >> 12) + 1;
  const rsq = R * R;
  if (b.age < b.Ts) {
    const s = ((b.age * 256) / b.Ts) | 0;
    const e = (s * s) >> 8;
    fillAxis(st.ux, Ka, 0, rsq, b.kx);
    fillAxis(st.uy, Ka, 0, rsq, b.ky);
    stamp(st, b.x, b.y, Ka, DOME, (b.A * e) >> 8);
    if (s > 170) {
      let d = (s - 170) * 3;
      if (d > 256) d = 256;
      const dd = (d * d) >> 8;
      const rq = (R * 128) >> 8;
      const Kd = (rq >> 4) + 1;
      fillAxis(st.ux, Kd, 0, rq * rq, 256);
      fillAxis(st.uy, Kd, 0, rq * rq, 256);
      stamp(st, b.x, b.y, Kd, DOME, -((((b.A * 56) >> 8) * dd) >> 8));
    }
    return;
  }
  const ta = b.age - b.Ts;
  let mm = 256;
  if (ta < b.Tcol) mm = smoothstep(((ta * 256) / b.Tcol) | 0);
  if (mm < 256) {
    fillAxis(st.ux, Ka, 0, rsq, b.kx);
    fillAxis(st.uy, Ka, 0, rsq, b.ky);
    stamp(st, b.x, b.y, Ka, DOME, (b.A * (256 - mm)) >> 8);
  }
  let ff = 256;
  if (ta >= b.Tcol) {
    const fr = ta - b.Tcol;
    if (fr < b.Tfill) {
      const g = 256 - (((fr * 256) / b.Tfill) | 0);
      ff = (g * g) >> 8;
    } else ff = 0;
  }
  if (ff > 0) {
    const Kc = (R >> 4) + 1;
    fillAxis(st.ux, Kc, 0, rsq, 256);
    fillAxis(st.uy, Kc, 0, rsq, 256);
    stamp(st, b.x, b.y, Kc, CRAT, ((((b.Dc * mm) >> 8) * ff) >> 8));
  }
  const tj = ta - b.Tj0;
  if (b.Hj > 0 && tj >= 0 && tj < 2 * b.Tju) {
    const s = ((tj * 256) / (2 * b.Tju)) | 0;
    const jp = (s * (256 - s)) >> 6;
    const rq = b.rj;
    const Kj = (rq >> 4) + 2;
    fillAxis(st.ux, Kj, 0, rq * rq, 256);
    fillAxis(st.uy, Kj, 0, rq * rq, 256);
    stamp(st, b.x, b.y, Kj, JETP, (b.Hj * jp) >> 8);
  }
  if (ta < b.Tr) {
    const s = ((ta * 256) / b.Tr) | 0;
    const se = 256 - (((256 - s) * (256 - s)) >> 8);
    const rf = b.R0 + ((b.L * se) >> 8);
    const fade = ((256 - s) * (256 - s)) >> 8;
    const ramp = s < 24 ? ((s * 256) / 24) | 0 : 256;
    const amp = (b.Ar * ((fade * ramp) >> 8)) >> 8;
    if (amp >= 2) stampRing(st, b.x, b.y, rf, b.lw, b.lamK, amp);
  }
}

function addDrop(st, d) {
  if (d.age < d.Tf) {
    const s = ((d.age * 256) / d.Tf) | 0;
    const cx16 = d.x0 + (((d.x1 - d.x0) * s) >> 8);
    const cy16 = d.y0 + (((d.y1 - d.y0) * s) >> 8);
    const arc = (s * (256 - s)) >> 6;
    const rb = (d.rd * (256 + (arc >> 1))) >> 8;
    const cx = (cx16 + 8) >> 4;
    const cy = (cy16 + 8) >> 4;
    const fx = cx16 - cx * 16;
    const fy = cy16 - cy * 16;
    const K = (rb >> 4) + 2;
    fillAxis(st.ux, K, fx, rb * rb, 256);
    fillAxis(st.uy, K, fy, rb * rb, 256);
    stamp(st, cx, cy, K, DOME, (d.rd * 512) >> 8);
    return;
  }
  const tl = d.age - d.Tf;
  const cx = (d.x1 + 8) >> 4;
  const cy = (d.y1 + 8) >> 4;
  const rc = (d.rd * 384) >> 8;
  if (tl < d.Tdf) {
    const g = 256 - (((tl * 256) / d.Tdf) | 0);
    const ff = (g * g) >> 8;
    const K = (rc >> 4) + 1;
    fillAxis(st.ux, K, 0, rc * rc, 256);
    fillAxis(st.uy, K, 0, rc * rc, 256);
    stamp(st, cx, cy, K, CRAT, (((rc * 260) >> 8) * ff) >> 8);
  }
  if (tl < d.Trd) {
    const s = ((tl * 256) / d.Trd) | 0;
    const se = 256 - (((256 - s) * (256 - s)) >> 8);
    const rf = ((rc * 205) >> 8) + ((100 * se) >> 8);
    const fade = ((256 - s) * (256 - s)) >> 8;
    const ramp = s < 24 ? ((s * 256) / 24) | 0 : 256;
    const amp = (24 * ((fade * ramp) >> 8)) >> 8;
    if (amp >= 2) stampRing(st, cx, cy, rf, 72, 26214, amp);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const Hh = st.H;
  const Wt = st.Wt;
  const CR = st.CR;
  const AI = st.AI;

  st.hc = (st.hc + 1) & 3;
  wetAll(st, st.hc, 0);

  // the crust and the dryness: two textures drifting past each other against a threshold
  const o1x = st.c1x >>> 26;
  const o1y = st.c1y >>> 25;
  const o2x = st.c2x >>> 26;
  const o2y = st.c2y >>> 25;
  const o3x = st.c3x >>> 26;
  const o3y = st.c3y >>> 25;
  const thr = THR[st.c8];
  const steps = st.steps;
  st.steps = 0;
  const ac = st.ac;
  const af = st.af;
  const bl = lerpQ(0, 100, st.bq);
  for (let y = 0; y < H; y++) {
    const r1 = ((y + o1y) & 127) * W;
    const r2 = ((y + o2y) & 127) * W;
    const r3 = ((y + o3y) & 127) * W;
    const hrow = (y + 1) * PW + 1;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const p1 = N1[r1 + ((x + o1x) & 63)];
      const n2 = N2[r2 + ((x + o2x) & 63)];
      const n = (3 * (p1 & 255) + n2) >> 2;
      const w = Wt[i];
      if (w !== 0) Wt[i] = w > steps ? w - steps : 0;
      // the damp counts in steps of eight, so a damp patch repaints an LED once in eight steps
      const wq = w & 248;
      const rv = RLF[r3 + ((x + o3x) & 63)];
      if (n <= thr && wq === 0) {
        // open, dry-as-ever mud: no crust and no damp
        CR[i] = 0;
        const rn = RN[i] - 128;
        let q = DM0 + (((n2 - 128) * bl) >> 8) + (rn >> 5);
        q = q < 0 ? 0 : q > 255 ? 255 : q;
        AI[i] = TN[i] | (q >> 4);
        Hh[hrow + x] = (((rv << 24) >> 24) * ac + (rv >> 8) * af) >> 8;
        continue;
      }
      let cc = n > thr ? (n - thr) * EDGE_GAIN : 0;
      cc = cc > 255 ? 255 : cc;
      const ccp = (cc * (255 - wq)) >> 8;
      CR[i] = ccp;
      const cm = ((p1 >> 8) * ccp) >> 8;
      const dm = (BASE0 * (255 - wq)) >> 8;
      let dry = dm + (((255 - dm) * ccp) >> 8);
      dry -= (dry * cm * 3) >> 10;
      dry += ((n2 - 128) * bl) >> 8;
      const rn = RN[i] - 128;
      let q = dry + (rn >> 5);
      q = q < 0 ? 0 : q > 255 ? 255 : q;
      AI[i] = TN[i] | (q >> 4);
      const rl = (((((rv << 24) >> 24) * ac + (rv >> 8) * af) >> 8) * (256 - ccp)) >> 8;
      Hh[hrow + x] = ((rn * ccp) >> 12) + ((ccp * 40) >> 8) - ((cm * 16) >> 8) + rl;
    }
  }

  // the events
  for (let i = 0; i < NB; i++) if (st.bub[i].on) addBubble(st, st.bub[i]);
  for (let i = 0; i < ND; i++) if (st.drp[i].on) addDrop(st, st.drp[i]);

  // replicate the edge into the border
  for (let y = 0; y < H; y++) {
    const r = (y + 1) * PW;
    Hh[r] = Hh[r + 1];
    Hh[r + PW - 1] = Hh[r + PW - 2];
  }
  for (let x = 0; x < PW; x++) {
    Hh[x] = Hh[PW + x];
    Hh[(PH - 1) * PW + x] = Hh[(PH - 2) * PW + x];
  }

  // light it
  for (let y = 0; y < H; y++) {
    const hrow = (y + 1) * PW + 1;
    for (let x = 0; x < W; x++) {
      let gx = Hh[hrow + x + 1] - Hh[hrow + x - 1];
      let gy = Hh[hrow + x + PW] - Hh[hrow + x - PW];
      gx = (gx >> 1) + 24;
      gy = (gy >> 1) + 24;
      gx = gx < 0 ? 0 : gx > 47 ? 47 : gx;
      gy = gy < 0 ? 0 : gy > 47 ? 47 : gy;
      const L = LT[gy * 48 + gx];
      const a = AI[y * W + x];
      const sp = ((L >>> 24) * SW[a]) >> 8;
      let r = ((ALB[a * 3] * (L & 255)) >> 7) + sp;
      let g = ((ALB[a * 3 + 1] * ((L >>> 8) & 255)) >> 7) + sp;
      let b = ((ALB[a * 3 + 2] * ((L >>> 16) & 255)) >> 7) + sp;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      display.setPixel(x, y, r, g, b);
    }
  }
}
