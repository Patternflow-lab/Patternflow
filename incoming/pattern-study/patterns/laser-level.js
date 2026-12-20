// ===== Patternflow pattern =====
// Title:   Laser Level
// Family:  lightsheet
// Idea:    Hundreds of polished drops hang on winch wires and together hold one surface that swells, sinks, rolls and twists, and the only light in the room is a stack of flat level sheets of laser light, so the surface shows in the dark only where a drop crosses a sheet, as glowing contour rings that tighten, pinch apart and join as it moves, and when the winches bring every drop level with one sheet the whole field flashes at once.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 623
// Round:   623
// ===============================
// @matrix 64x128
// @knobs Relief=-1..1, Drops=0..4, Planes=-1..1, Band=-1..1
//
// Knob 1: Relief. How far the winches throw the drops. At -1 the field hardly leaves the level,
// so a sheet runs through it in wide islands of light; in the middle the surface rises and falls
// through a few sheets and is drawn in rings; at 1 it heaves through all of them and the rings
// crowd into tight bundles on every slope.
// Knob 2: Drops. How many drops hang: nine to a row at 0, nineteen in the middle, twenty-four at 4,
// with as many rows as keep the lattice square.
// Knob 3: Planes. How close the laser sheets stack. At -1 there is one sheet and the surface shows
// as a single line where it crosses it; in the middle the sheets stand thirty centimetres apart; at
// 1 they stand eleven apart and every slope is drawn as a rainbow of close contours.
// Knob 4: Band. How thick each sheet of light is. At -1 a sheet is a pencil line and lights only the
// drops that hang right in it; in the middle a drop glows for a hand's width either side; at 1 the
// sheets are slabs and the surface is painted in broad bands of colour.
//
// A field of polished drops hangs in a dark hall, each from its own winch in the ceiling. The
// winches play a score: a dome that breathes up and sinks into a pit, a hill and a hollow that
// circle each other, a saddle that turns, rings that run out from a point, waves that roll across,
// a plane that tilts and swings round. Every few dozen seconds the score moves on to another
// figure, and the drops, each on a winch that can only go so fast, follow with a lag and settle
// with a small bounce. Now and then the score brings every drop level with one sheet and the whole
// field lights at once before it breaks up again. The light is a laser level on a tripod: a stack
// of flat sheets, each a colour by its height, red low and violet high, that lights a drop only
// where the drop hangs in it. So the drops between the sheets stay dark copper and the surface is
// drawn by its contours. The level drifts up and down a hand's width as it is set, and the contours
// slide over the field even while it holds still. We look down on the field from a gallery.
//
// Everything is integer and runs at 60 ticks a second. A drop's height is Q16 metres; the winch
// pulls it toward its target with a spring and a damper and can only move a centimetre a tick. The
// view is a pinhole 5 m above the level of the drops, looking down 60 degrees. The device twin,
// laser-level.h, draws the same frames; the random generator is a xorshift seeded from two 32-bit
// draws and the sine is Bhaskara's.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 600; // ticks the winches have been playing before the panel opens: ten seconds
const HC = 20480; // the eye's height over the drops' level, Q12 m: 5 m
const CT = 8192, ST = 14189; // the eye looks down 60 degrees, Q14
const FQ = 2000; // the lens: 125 LEDs to the metre at a metre's distance, Q4
const XS = 14746; // the field's width, Q12 m: 3.6 m
const Z0 = 2048, ZS = 25395; // its near edge and its depth, Q12 m: 0.5 m out, 6.2 m deep
const ZC = Z0 + (ZS >> 1); // its middle
const ND = 24 * 40; // drops at most
const HM = 85197; // how far above and below the level the sheets reach, Q16 m: 1.3 m
const PS = 39322; // the heights the colours run over, Q16 m: red at 0.6 m down to violet at 0.6 m up
const RDQ = 2621; // a drop's radius, Q16 m, when nineteen hang to a row: 4 cm; fewer drops are bigger
const VMX = 655; // the fastest a winch moves, Q16 m a tick: 0.6 m/s
const TR = 300; // ticks the score takes to move from one figure to the next

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// floor division
const fdiv = (a, b) => (a >= 0 ? tdiv(a, b) : -tdiv(-a + b - 1, b));
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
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

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}

// e^-x at x = q / 64, Q12
const G = new Int32Array(512);
G[0] = 4096;
for (let q = 1; q < 512; q++) G[q] = (G[q - 1] * 64519) >> 16;
const gau = (q) => (q < 512 ? G[q] : 0);

// the sheets' colours by height, low to high: deep red, orange, yellow, green, cyan, blue, violet
const PAL = new Int32Array(64 * 3);
{
  const A = [
    [0, 255, 24, 8], [11, 255, 92, 0], [21, 255, 190, 0], [32, 60, 255, 40],
    [42, 0, 220, 230], [53, 40, 90, 255], [63, 170, 40, 255],
  ];
  for (let t = 0; t < 64; t++) {
    let k = 0;
    while (k < A.length - 2 && t > A[k + 1][0]) k++;
    const a = A[k], b = A[k + 1], f = tdiv((t - a[0]) * 256, b[0] - a[0]);
    for (let c = 0; c < 3; c++) PAL[t * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
}

// soft dots at four sub-LED places a side, 5x5: big, small and tiny
const KB = new Int32Array(16 * 25), KS = new Int32Array(16 * 25), KT = new Int32Array(16 * 25);
for (let sy = 0; sy < 4; sy++)
  for (let sx = 0; sx < 4; sx++)
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const dx = (i - 2) * 16 + 8 - (sx * 4 + 2), dy = (j - 2) * 16 + 8 - (sy * 4 + 2);
        const d2 = dx * dx + dy * dy;
        const o = (sy * 4 + sx) * 25 + j * 5 + i;
        let a = 256 - tdiv(d2 * 256, 784); // radius 1.75 LEDs
        KB[o] = a > 0 ? (a * a) >> 8 : 0;
        a = 256 - tdiv(d2 * 256, 400); // 1.25
        KS[o] = a > 0 ? (a * a) >> 8 : 0;
        a = 256 - tdiv(d2 * 256, 225); // 0.94
        KT[o] = a > 0 ? (a * a) >> 8 : 0;
      }
// and a large one, 7x7
const KG = new Int32Array(16 * 49);
for (let sy = 0; sy < 4; sy++)
  for (let sx = 0; sx < 4; sx++)
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 7; i++) {
        const dx = (i - 3) * 16 + 8 - (sx * 4 + 2), dy = (j - 3) * 16 + 8 - (sy * 4 + 2);
        const a = 256 - tdiv((dx * dx + dy * dy) * 256, 1731); // radius 2.6 LEDs
        KG[(sy * 4 + sx) * 49 + j * 7 + i] = a > 0 ? (a * a) >> 8 : 0;
      }

// the knobs' anchors at -1, 0 and 1
const NXA = [9, 13, 19, 22, 24]; // drops to a row
const RAA = [13107, 32768, 60293]; // how far the winches throw, Q16 m: 0.2, 0.5, 0.92
const DNA = [183, 853, 2327]; // sheets to the metre, Q8: one in 1.4 m, 0.3 m, 0.11 m
const BDA = [786, 2949, 13107]; // a sheet's half thickness, Q16 m: 1.2 cm, 4.5 cm, 20 cm

// the score's figures
const F_DOME = 0, F_PAIR = 1, F_SADDLE = 2, F_RIPPLE = 3, F_ROLL = 4, F_TILT = 5, F_LEVEL = 6;
const NP = 16; // a figure's numbers: type, age, length, then its own

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    nx: 0, nz: 0, nd: 0, dxs: 0,
    DU: new Int32Array(ND), DW: new Int32Array(ND), // each drop across from the middle and out, Q12 m
    Y: new Int32Array(ND), V: new Int32Array(ND), // its height, Q16 m, and how fast it moves, Q16 m a tick
    JT: new Int32Array(ND), // how far its wire is off, Q16 m
    FA: new Int32Array(NP), FB: new Int32Array(NP), // the figure playing and the next
    FX: new Int32Array(2 * 12), // each figure's numbers this tick
    bt: -1, // ticks into the move to the next figure, -1 while one figure plays
    ls: 1, // which side of the level the last levelling went to
    pc1: 0, pc2: 0, // the level's drift
    OY: new Int32Array(ND), // the heights while the lattice is laid again
    QX: new Int32Array(ND), QY: new Int32Array(ND), // the quarter LED each drop was last drawn at
    qok: 0, // whether they hold
    BF: new Uint16Array(N * 3), // the frame
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// lay the lattice for this many drops to a row
function lattice(s, nx) {
  s.nx = nx;
  s.dxs = tdiv(XS, nx - 1);
  s.nz = 1 + tdiv(ZS, s.dxs);
  s.nd = nx * s.nz;
  s.qok = 0;
  for (let j = 0; j < s.nz; j++)
    for (let i = 0; i < nx; i++) {
      const d = j * nx + i;
      s.DU[d] = -(XS >> 1) + i * s.dxs;
      s.DW[d] = Z0 + j * s.dxs - ZC;
      s.JT[d] = hsh(i, j, 7) * 4; // up to half a centimetre
    }
}

// a new figure, never the type just played
function pick(s, F, prev) {
  let t = rndi(s, 6);
  if (t === prev) t = (t + 1 + rndi(s, 5)) % 6;
  if (prev !== F_LEVEL && rndi(s, 9) === 0) t = F_LEVEL; // now and then, the field comes level
  F.fill(0);
  F[0] = t;
  F[1] = 0;
  F[2] = t === F_LEVEL ? 240 + rndi(s, 120) : 720 + rndi(s, 720);
  for (let k = 3; k < NP; k++) F[k] = rndi(s, 4096);
  // frequencies, Q8 angle units a tick: periods between 14 and 40 seconds
  F[4] = 440 + rndi(s, 800);
  F[5] = 440 + rndi(s, 800);
  F[6] = 440 + rndi(s, 800);
  F[7] = rndi(s, 2) ? 1 : -1;
  if (t === F_LEVEL) {
    // the sheet to bring the drops to: 15 to 60 cm from the level, the other side from last time
    s.ls = -s.ls;
    const gap = sheetGap(s);
    F[3] = fdiv(s.ls * (9830 + rndi(s, 29491)) - sheetMid(s) + (gap >> 1), gap);
  }
}

// this tick's numbers for a figure, into FX at slot k
function prep(s, F, k) {
  const X = s.FX, o = k * 12, a = F[1];
  const p1 = (F[3] + ((F[4] * a) >> 8)) & 4095;
  const p2 = (F[8] + ((F[5] * a) >> 8)) & 4095;
  const p3 = (F[9] + ((F[6] * a) >> 8)) & 4095;
  switch (F[0]) {
    case F_DOME: {
      // a dome wandering over the field that breathes up and sinks into a pit
      X[o] = (SIN[p1] * 3686) >> 14; // across, up to 0.9 m
      X[o + 1] = (SIN[p2] * 6554) >> 14; // out, up to 1.6 m
      X[o + 2] = (SIN[p3] * 5) >> 4; // its height, Q12: from a pit at -1.25 to a dome at 1.25
      X[o + 2] += 1200;
      const sg = 4096 + (F[10] >> 1); // its width, Q12 m: 1 to 1.5
      X[o + 3] = (sg * sg) >> 18; // Q6 for the table
      break;
    }
    case F_PAIR: {
      // a hill and a hollow that circle each other
      const th = (F[3] + F[7] * ((F[4] * a) >> 8)) & 4095;
      const r0 = 3277 + (F[10] >> 2); // how far from the middle, Q12 m: 0.8 to 1.05
      X[o] = (COS(th) * r0) >> 14;
      X[o + 1] = (SIN[th] * r0) >> 14;
      X[o + 1] = (X[o + 1] * 3) >> 1; // the field is deeper than it is wide
      const sg = 3277 + (F[11] >> 2); // 0.8 to 1.05 m
      X[o + 3] = (sg * sg) >> 18;
      X[o + 2] = 4096 + (SIN[p2] >> 4); // how tall, Q12
      break;
    }
    case F_SADDLE: {
      // a saddle that turns about the middle and slowly turns over
      const th = (F[3] + F[7] * ((F[4] * a) >> 9)) & 4095;
      X[o] = COS(th);
      X[o + 1] = SIN[th];
      X[o + 2] = SIN[p2] >> 2; // its depth and which way up, Q12
      X[o + 3] = 1 + (((6554 + (F[10] >> 2)) * (6554 + (F[10] >> 2))) >> 12); // its reach squared, Q12: 1.6 to 1.85 m
      break;
    }
    case F_RIPPLE: {
      // rings that run out from a point
      X[o] = (SIN[p1] * 2458) >> 14;
      X[o + 1] = (SIN[p2] * 4915) >> 14;
      X[o + 2] = (F[7] * F[6] * a) >> 7; // the rings' phase, runs out or in
      X[o + 3] = 2731 + (F[10] >> 2); // angle units to the metre: wavelength 1.1 to 1.5 m
      X[o + 4] = 4096 - (SIN[p3] >> 3); // how tall, Q12
      break;
    }
    case F_ROLL: {
      // two trains of waves rolling across
      const t1 = F[3], t2 = (F[3] + 1024 + (F[10] >> 2)) & 4095;
      const k1 = 2276 + (F[11] >> 2), k2 = 1638 + (F[12] >> 2); // 1.1 to 1.8 m, 1.4 to 2.5 m
      X[o] = (COS(t1) * k1) >> 14;
      X[o + 1] = (SIN[t1] * k1) >> 14;
      X[o + 2] = (COS(t2) * k2) >> 14;
      X[o + 3] = (SIN[t2] * k2) >> 14;
      X[o + 4] = (F[4] * a) >> 7;
      X[o + 5] = (F[7] * F[5] * a) >> 8;
      break;
    }
    case F_TILT: {
      // a plane that tilts and swings round
      const th = (F[3] + F[7] * ((F[4] * a) >> 9)) & 4095;
      X[o] = COS(th);
      X[o + 1] = SIN[th];
      X[o + 2] = (SIN[p2] >> 2) + (F[7] * 1024); // how steep, Q12
      break;
    }
    default:
      break;
  }
}

// a figure's height at one drop, Q12 of the throw; u across, w out from the middle, Q12 m
function shape(s, F, k, u, w) {
  const X = s.FX, o = k * 12;
  switch (F[0]) {
    case F_DOME: {
      const du = u - X[o], dw = w - X[o + 1];
      const q = tdiv(du * du + dw * dw, X[o + 3] << 12);
      return (X[o + 2] * gau(q)) >> 12;
    }
    case F_PAIR: {
      let du = u - X[o], dw = w - X[o + 1];
      const qa = tdiv(du * du + dw * dw, X[o + 3] << 12);
      du = u + X[o];
      dw = w + X[o + 1];
      const qb = tdiv(du * du + dw * dw, X[o + 3] << 12);
      return (X[o + 2] * (gau(qa) - gau(qb))) >> 12;
    }
    case F_SADDLE: {
      const su = (u * X[o] - w * X[o + 1]) >> 14, sw = (u * X[o + 1] + w * X[o]) >> 14;
      let f = tdiv(su * su - sw * sw, X[o + 3]);
      f = f > 6144 ? 6144 : f < -6144 ? -6144 : f;
      return (f * X[o + 2]) >> 12;
    }
    case F_RIPPLE: {
      const du = u - X[o], dw = w - X[o + 1];
      const d2 = du * du + dw * dw;
      const r = isqrt(d2);
      const ph = (((r * X[o + 3]) >> 12) - X[o + 2]) & 4095;
      const env = gau(tdiv(d2, 1638400)); // fades over 2.5 m
      return (((SIN[ph] * env) >> 14) * X[o + 4]) >> 12;
    }
    case F_ROLL: {
      const a1 = (((u * X[o] + w * X[o + 1]) >> 12) - X[o + 4]) & 4095;
      const a2 = (((u * X[o + 2] + w * X[o + 3]) >> 12) - X[o + 5]) & 4095;
      return (SIN[a1] * 2 + SIN[a2]) >> 4;
    }
    case F_TILT: {
      const d = (u * X[o] + w * X[o + 1]) >> 14; // Q12 m along the slope
      return (tdiv(d * 1638, 4096) * X[o + 2]) >> 12; // a metre of run is 0.4 of the throw
    }
    default:
      return 0;
  }
}

// the sheets: how far apart they stand, Q16 m, and where the middle one is: half a gap over the level, or 12 cm when the
// gap is wide, or a quarter of the throw when the winches hardly move, as the level drifts; the drift goes as far as the
// winches throw, so a low field still meets its sheet
const sheetGap = (s) => tdiv(16777216, at3(DNA, s.k3));
function sheetMid(s) {
  const ra = at3(RAA, s.k1);
  let g = sheetGap(s) >> 1;
  g = g < 7864 ? g : 7864;
  g = g < ra >> 2 ? g : ra >> 2;
  return g + ((((SIN[s.pc1 >> 8] * 6554 + SIN[s.pc2 >> 8] * 2621) >> 14) * ra) >> 15);
}
// a sheet's colour by its height, Q16 m
const palAt = (h) => {
  const c = tdiv((h + PS) * 63, PS * 2);
  return c < 0 ? 0 : c > 63 ? 63 : c;
};

function tick(s) {
  s.tc++;
  s.pc1 = (s.pc1 + 173) & 1048575; // the level drifts: once in 101 s
  s.pc2 = (s.pc2 + 311) & 1048575; // and once in 56 s
  const FA = s.FA, FB = s.FB;
  FA[1]++;
  if (s.bt < 0 && FA[1] >= FA[2]) {
    pick(s, FB, FA[0]);
    s.bt = 0;
  }
  if (s.bt >= 0) FB[1]++;
  prep(s, FA, 0);
  if (s.bt >= 0) prep(s, FB, 1);
  const ra = at3(RAA, s.k1);
  const mid = sheetMid(s);
  const gap = sheetGap(s);
  // the sheet a levelling figure brings the drops to
  const hla = mid + FA[3] * gap, hlb = mid + FB[3] * gap;
  // the hall's slow swell under every figure, thrown as far as the figures
  const b1 = (s.tc * 3) & 4095, b2 = (s.tc * 5 + 1000) & 4095;
  const w = s.bt < 0 ? 0 : tdiv(s.bt * 256, TR);
  const wa = 256 - w;
  for (let d = 0; d < s.nd; d++) {
    const u = s.DU[d], v = s.DW[d];
    let swell = (SIN[(((u * 5) >> 4) + ((v * 3) >> 5) - b1) & 4095] * 5898 + SIN[(((v * 9) >> 5) - ((u * 3) >> 5) + b2) & 4095] * 4588) >> 14;
    swell = (swell * ra) >> 15;
    let ta = FA[0] === F_LEVEL ? hla + (swell >> 2) : ((ra * shape(s, FA, 0, u, v)) >> 12) + swell;
    if (s.bt >= 0) {
      const tb = FB[0] === F_LEVEL ? hlb + (swell >> 2) : ((ra * shape(s, FB, 1, u, v)) >> 12) + swell;
      ta = (ta * wa + tb * w) >> 8;
    }
    let tg = ta + s.JT[d];
    tg = tg > 85197 ? 85197 : tg < -85197 ? -85197 : tg; // the winches stop at 1.3 m either way
    // the winch: a spring and a damper, and a top speed
    const e = tg - s.Y[d];
    let vv = s.V[d] + ((e * 16) >> 10) - ((s.V[d] * 35) >> 8);
    vv = vv > VMX ? VMX : vv < -VMX ? -VMX : vv;
    s.V[d] = vv;
    s.Y[d] += vv;
  }
  if (s.bt >= 0) {
    s.bt++;
    if (s.bt >= TR) {
      FA.set(FB);
      s.bt = -1;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const nx = NXA[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    lattice(s, nx);
    s.pc1 = rndi(s, 4096) << 8;
    s.pc2 = rndi(s, 4096) << 8;
    pick(s, s.FA, F_LEVEL);
    s.FA[0] = F_DOME; // the panel opens on a breathing dome, near its top
    s.FA[2] = 900 + rndi(s, 300);
    s.FA[9] = (900 - ((s.FA[6] * PRE) >> 8)) & 4095;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (nx !== s.nx) {
    // a new lattice: every drop starts where its old neighbour hung
    const oy = s.OY, onx = s.nx, onz = s.nz;
    oy.set(s.Y);
    lattice(s, nx);
    for (let j = 0; j < s.nz; j++)
      for (let i = 0; i < nx; i++) {
        const oi = tdiv(i * (onx - 1) + ((nx - 1) >> 1), nx - 1), oj = tdiv(j * (onz - 1) + ((s.nz - 1) >> 1), s.nz - 1);
        s.Y[j * nx + i] = oy[oj * onx + oi];
        s.V[j * nx + i] = 0;
      }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the panel: a point in the hall, Q12 m, to Q4 LEDs; false behind the eye
const PX = new Int32Array(3);
function proj(x, y, z) {
  const dy = y - HC;
  const zc = (z * CT - dy * ST) >> 14;
  if (zc < 1024) return false;
  const yc = (dy * CT + z * ST) >> 14;
  PX[0] = 512 + tdiv(FQ * x, zc);
  PX[1] = 1024 - tdiv(FQ * yc, zc);
  PX[2] = zc;
  return true;
}

// a soft dot at (x, y), Q4, colour (r, g, b) at strength k of 256, from a kernel w LEDs a side
function dot(B, K, w, x, y, r, g, b, k) {
  const bx = (x >> 4) - (w >> 1), by = (y >> 4) - (w >> 1);
  const ko = (((y & 15) >> 2) * 4 + ((x & 15) >> 2)) * w * w;
  const rk = (r * k) >> 8, gk = (g * k) >> 8, bk = (b * k) >> 8;
  for (let j = 0; j < w; j++) {
    const yy = by + j;
    if (yy < 0 || yy >= H) continue;
    for (let i = 0; i < w; i++) {
      const xx = bx + i;
      if (xx < 0 || xx >= W) continue;
      const a = K[ko + j * w + i];
      if (a === 0) continue;
      const o = (yy * W + xx) * 3;
      B[o] += (rk * a) >> 8;
      B[o + 1] += (gk * a) >> 8;
      B[o + 2] += (bk * a) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const B = s.BF;
  B.fill(0);
  const mid = sheetMid(s);
  const gap = sheetGap(s);
  const bd = at3(BDA, s.k4);
  const rd = tdiv(s.dxs * RDQ, 819); // the drops' radius goes with their spacing
  const rch = bd + rd;
  // the drops
  for (let j = s.nz - 1; j >= 0; j--)
    for (let i = 0; i < s.nx; i++) {
      const d = j * s.nx + i;
      const u = s.DU[d], z = s.DW[d] + ZC, yq = s.Y[d];
      if (!proj(u, yq >> 4, z)) continue;
      const sx = PX[0], sy = PX[1], zc = PX[2];
      // the quarter LED to draw at only moves when the drop has gone half a quarter past it, so a drop that
      // turns round on the edge of one does not shake
      let qx = s.QX[d], qy = s.QY[d];
      if (!s.qok) {
        qx = sx >> 2;
        qy = sy >> 2;
      } else {
        if (sx >= (qx << 2) + 6) qx = (sx - 2) >> 2;
        else if (sx < (qx << 2) - 2) qx = (sx + 2) >> 2;
        if (sy >= (qy << 2) + 6) qy = (sy - 2) >> 2;
        else if (sy < (qy << 2) - 2) qy = (sy + 2) >> 2;
      }
      s.QX[d] = qx;
      s.QY[d] = qy;
      // the copper in the dark, a little brighter the higher it hangs
      let am = 150 + (yq >> 9);
      am = am < 40 ? 40 : am > 300 ? 300 : am;
      let r = (80 * am) >> 8, g = (52 * am) >> 8, b = (34 * am) >> 8;
      // and the sheet it hangs deepest in: where thick sheets overlap, the nearer middle wins
      const nn = fdiv(yq - mid, gap);
      let lit = 0, hb = 0;
      for (let n = nn - 1; n <= nn + 2; n++) {
        const h = mid + n * gap;
        if (h < -HM || h > HM) continue;
        const e = iabs(yq - h);
        if (e >= rch) continue;
        let p = e <= bd ? 256 : 256 - tdiv((e - bd) * 256, rd);
        p = (p * p) >> 8;
        if (p > lit) {
          lit = p;
          hb = h;
        }
      }
      if (lit > 0) {
        const ci = palAt(hb);
        r += (PAL[ci * 3] * lit) >> 8;
        g += (PAL[ci * 3 + 1] * lit) >> 8;
        b += (PAL[ci * 3 + 2] * lit) >> 8;
        if (lit > 160) {
          const c = (lit - 160) >> 1;
          r += c;
          g += c;
          b += c;
        }
      }
      // the kernel by how big the drop looks: as far as a 4 cm drop would be to look the same
      const ze = tdiv(zc * RDQ, rd);
      if (ze < 14746) dot(B, KG, 7, (qx << 2) + 2, (qy << 2) + 2, r, g, b, 256);
      else dot(B, ze < 21299 ? KB : ze < 26624 ? KS : KT, 5, (qx << 2) + 2, (qy << 2) + 2, r, g, b, 256);
    }
  s.qok = 1;
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    const r = B[o], g = B[o + 1], b = B[o + 2];
    display.setPixel(p & 63, p >> 6, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
}
