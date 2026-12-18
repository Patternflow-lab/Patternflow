// ===== Patternflow pattern =====
// Title:   Tumble Dry
// Family:  laundry
// Idea:    Two dryers stacked in a laundromat, one with the whites and one with the colours, each seen through its round glass door: the turning drum carries the washing up its wall on three paddles and lets it go high on the rising side, so towels, shirts and socks fall open across the glass and land in a heap that is carried up again, and every so often a drum stops, the heap slumps, and it turns back the other way.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 593
// Round:   593
// ===============================
// @matrix 64x128
// @knobs Spin=-1..1, Load=0..4, Damp=-1..1, Reverse=-1..1
//
// Knob 1: Spin. How fast the drums turn. At -1 slowly, and the washing only rolls over itself at the bottom. At the opening the wall and its paddles carry it up the rising side until, more than halfway up, it peels off and falls across the drum into the heap. At 1 faster than it can fall, so it is pressed to the wall in a ring that goes round with the drum.
// Knob 2: Load. How much is in each drum: 3, 5, 6 at the opening, 8 or 10 things, socks, shirts, towels, trousers and sheets. Things added are dropped in at the top; things taken away vanish.
// Knob 3: Damp. At -1 the washing is dry: light, it floats down and opens wide as it falls. At the opening it is half dry. At 1 it is just out of the washer: dark with water, it clings to the wall, falls in wads that barely open, and mists the lower half of the glass.
// Knob 4: Reverse. How often a drum stops and turns back: every minute and a half at -1, every twenty seconds or so at the opening, every five seconds at 1.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 300;
const ND = 2; // drums
const CX = 32; // the drums' middles, in LEDs; the top one holds the whites
const CYS = [31, 97];
const RO = 30, RG = 27, RB = 13; // the door's rim, its glass, and the back of the drum as it looks through it
const RW = 26 * 256; // the drum's wall in 1/256 LED
const PH = 5 * 256, PT = 256; // a paddle stands 5 LEDs off the wall and is 2 thick
const G = 21; // gravity, 1/256 LED a tick a tick
const ACC = 6; // how fast a drum gets up to its turn
const GM = 13, KM = 5; // things in a drum, nodes in a thing
const NLOAD = [3, 5, 6, 8, 10];

// a thing: its nodes, the length between them and its half width, in 1/256 LED; how often it turns up
const TYK = [2, 3, 4, 4, 5];
const TYL = [1344, 1856, 1856, 2176, 2176];
const TYW = [768, 1344, 1504, 1152, 1664];
const TYP = [3, 3, 2, 2, 1]; // sock, shirt, towel, trousers, sheet

// the whites and the colours
const PAL = [
  [236, 232, 220, 244, 226, 188, 168, 198, 236, 242, 168, 190, 240, 222, 132, 196, 198, 204, 158, 222, 192, 204, 182, 232, 236, 232, 220],
  [70, 110, 190, 210, 44, 52, 44, 150, 84, 170, 60, 140, 226, 170, 40, 236, 110, 36, 24, 150, 160, 176, 160, 100, 96, 84, 204],
];
const STR = [
  [44, 54, 110],
  [236, 232, 220],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << ((31 - Math.clz32(n)) & ~1);
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// each thing's box this tick, for which pairs of things can touch
const BX0 = new Int32Array(GM), BX1 = new Int32Array(GM), BY0 = new Int32Array(GM), BY1 = new Int32Array(GM);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

const K_W = [230, 400, 820]; // the drum's turn, 1/65536 of a turn a tick
const K_KEEP = [249, 253, 255]; // what a node keeps of its speed through the air, of 256
const K_FLAP = [3, 1, 0]; // and how much more the rest of a thing loses than its first node
const K_MIN = [210, 150, 70]; // how short a link may fold, of 256
const K_MU = [90, 140, 220]; // the grip of the wall, of 256
const K_ADH = [0, 4, 11]; // how hard wet cloth clings to the wall, 1/256 LED a tick a tick
const K_WET = [256, 226, 188]; // wet cloth is darker
const K_OPEN = [110, 70, 20]; // how much wider a thing opens in the air, of 256
const K_FOG = [0, 0, 130]; // mist on the glass, of 256
const K_REV = [5400, 1200, 300]; // ticks between reversals

// the drum's box: 64 by 64 LEDs round its middle
const BW = 64, BH = 64;

function newState() {
  const NN = ND * GM * KM;
  return {
    init: 0, rs: 1, acc: 0,
    sv: 0, ni: 2, dv: 0, rv: 15,
    // the picture and what does not move
    FB: new Uint8Array(W * H * 3),
    BASE: new Uint8Array(W * H * 3),
    AR: new Uint8Array(BW * BH), RR: new Uint8Array(BW * BH), LIT: new Uint8Array(BW * BH),
    GLR: new Uint8Array(BW * BH), FOGW: new Uint8Array(BW * BH),
    PAT: new Uint8Array(28 * 256),
    // each row of the box: the first and last LED on the glass; the LEDs the glare lies on
    XS: new Int32Array(BH), XE: new Int32Array(BH), GLI: new Int32Array(256), GLV: new Int32Array(256), GLN: 0,
    // nodes, in 1/256 LED from the drum's middle, and where they were a tick ago
    X: new Int32Array(NN), Y: new Int32Array(NN), OX: new Int32Array(NN), OY: new Int32Array(NN),
    NC: new Uint8Array(NN), NC2: new Uint8Array(NN),
    // things
    TK: new Int32Array(ND * GM), TL: new Int32Array(ND * GM), TW: new Int32Array(ND * GM),
    TP: new Int32Array(ND * GM), TF: new Int32Array(ND * GM), TA: new Int32Array(ND * GM), TC: new Int32Array(ND * GM * 3),
    // drums
    A: new Int32Array(ND), OM: new Int32Array(ND), DIR: new Int32Array(ND),
    RT: new Int32Array(ND), PZ: new Int32Array(ND), SPD: new Int32Array(ND), NA: new Int32Array(ND),
  };
}

function tables(s) {
  // unit directions for 256 angles, to find each LED's angle by the nearest
  const UX = new Int32Array(256), UY = new Int32Array(256);
  for (let a = 0; a < 256; a++) {
    UX[a] = cosQ(a * 256);
    UY[a] = sinQ(a * 256);
  }
  for (let by = 0; by < BH; by++) {
    for (let bx = 0; bx < BW; bx++) {
      const hx = 2 * (bx - 32) + 1, hy = 2 * (by - 32) + 1;
      let best = -2147483647, ba = 0;
      for (let a = 0; a < 256; a++) {
        const d = hx * UX[a] + hy * UY[a];
        if (d > best) {
          best = d;
          ba = a;
        }
      }
      const i = by * BW + bx;
      s.AR[i] = ba;
      const r = isqrt(hx * hx + hy * hy) >> 1;
      s.RR[i] = r > 255 ? 255 : r;
      // the lamp at the top of the drum
      let l = 236 - Math.floor(((hy + 64) * 90) / 128);
      const ly = hy + 44;
      const ld = hx * hx + ly * ly;
      if (ld < 400) l += Math.floor(((400 - ld) * 50) / 400);
      s.LIT[i] = l < 0 ? 0 : l > 255 ? 255 : l;
      // the glare on the glass, high on the left
      let g = 0;
      if (r >= RG - 5 && r <= RG - 2 && ba >= 138 && ba <= 186) {
        const e = ba < 162 ? ba - 138 : 186 - ba;
        g = e * 3 + (r === RG - 3 || r === RG - 4 ? 20 : 0);
      }
      if (r >= 9 && r <= 11 && ba >= 22 && ba <= 30) g = 24;
      s.GLR[i] = g;
      // the mist gathers low on the glass
      const f = (((hy + 8) * 255) / 52) | 0;
      s.FOGW[i] = f < 0 ? 0 : f > 255 ? 255 : f;
    }
  }
  for (let by = 0; by < BH; by++) {
    s.XS[by] = BW;
    s.XE[by] = -1;
    for (let bx = 0; bx < BW; bx++) {
      if (s.RR[by * BW + bx] >= RG) continue;
      if (s.XS[by] === BW) s.XS[by] = bx;
      s.XE[by] = bx;
    }
  }
  s.GLN = 0;
  for (let i = 0; i < BW * BH && s.GLN < 256; i++) {
    if (s.GLR[i] === 0 || s.RR[i] >= RG) continue;
    s.GLI[s.GLN] = i;
    s.GLV[s.GLN] = s.GLR[i];
    s.GLN++;
  }
  // the inside of the drum by radius and angle on the drum
  for (let r = 0; r < 28; r++) {
    for (let a = 0; a < 256; a++) {
      let v;
      if (r < 2) v = 78;
      else if (r < RB) {
        v = 52;
        if (r % 3 === 1 && ((a + r * 5) & 15) < 3) v = 24;
        if (r === RB - 1) v = 34;
      } else {
        v = 36 + (r - RB) * 4;
        if ((a & 7) === 0 && (r & 1) === 1) v -= 16;
        const pa = (a * 3 + 2) & 255;
        if (pa < 5) v = 96 + (r - RB) * 6;
        else if (pa < 7) v = 20;
      }
      s.PAT[r * 256 + a] = v;
    }
  }
  // the fronts of the dryers, their doors and the strip between them
  const B = s.BASE;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = 112 - ((y & 63) >> 2), g = 114 - ((y & 63) >> 2), b = 120 - ((y & 63) >> 2);
      if (y === 0 || y === 127) { r = 70; g = 72; b = 78; }
      if (y >= 61 && y <= 66) {
        r = 34; g = 36; b = 42;
        if (y === 61 || y === 66) { r = 56; g = 58; b = 64; }
        if (y >= 63 && y <= 64 && x >= 28 && x <= 35) { r = 150; g = 152; b = 160; }
        if (y === 63 && x >= 30 && x <= 33) { r = 16; g = 16; b = 18; }
      }
      for (let d = 0; d < ND; d++) {
        const hx = 2 * (x - CX) + 1, hy = 2 * (y - CYS[d]) + 1;
        const r2 = hx * hx + hy * hy;
        if (r2 < 4 * RO * RO) {
          const rr = isqrt(r2) >> 1;
          // the door's rim, lit from high on the left
          let v = 150 + (((-hx - hy) * 40) / 84 | 0);
          if (rr >= RO - 1) v -= 40;
          if (rr <= RG) v = 30;
          r = v; g = v + 2; b = v + 8;
        }
      }
      B[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      B[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      B[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
}

// a thing dropped into drum d, laid out from (x, y) at angle a
function place(s, d, j, x, y, a) {
  const t = d * GM + j, k = s.TK[t], L = s.TL[t];
  const ux = (cosQ(a) * L) >> 14, uy = (sinQ(a) * L) >> 14;
  for (let n = 0; n < k; n++) {
    const q = t * KM + n;
    s.X[q] = x + ux * n;
    s.Y[q] = y + uy * n;
    s.OX[q] = s.X[q];
    s.OY[q] = s.Y[q];
    s.NC[q] = 0;
  }
  s.TA[t] = 0;
}

function pick(s, d, j) {
  const t = d * GM + j;
  let w = rndi(s, 11), ty = 0;
  while (w >= TYP[ty]) {
    w -= TYP[ty];
    ty++;
  }
  s.TK[t] = TYK[ty];
  s.TL[t] = TYL[ty];
  s.TW[t] = TYW[ty];
  const c = rndi(s, 9);
  s.TC[t * 3] = PAL[d][c * 3];
  s.TC[t * 3 + 1] = PAL[d][c * 3 + 1];
  s.TC[t * 3 + 2] = PAL[d][c * 3 + 2];
  const p = rndi(s, 20);
  s.TP[t] = p < 12 ? 0 : p < 17 ? 1 : 2;
  s.TF[t] = rndi(s, 128);
}

function drum(s, d) {
  // the motor: turn, stop, turn back
  if (s.PZ[d] > 0) {
    s.PZ[d]--;
    if (s.PZ[d] === 0) {
      s.DIR[d] = -s.DIR[d];
      s.RT[d] = (at3(K_REV, s.rv) * (224 + rndi(s, 64))) >> 8;
    }
  } else if (--s.RT[d] <= 0) s.PZ[d] = 80;
  const tw = s.PZ[d] > 0 ? 0 : (s.DIR[d] * at3(K_W, s.sv) * s.SPD[d]) >> 8;
  const om = s.OM[d];
  s.OM[d] = om < tw ? (tw - om > ACC ? om + ACC : tw) : om > tw ? (om - tw > ACC ? om - ACC : tw) : om;
  s.A[d] = (s.A[d] + s.OM[d]) & 65535;
  const OM = s.OM[d], A = s.A[d];

  const n = s.NA[d];
  const keep = at3(K_KEEP, s.dv), flap = at3(K_FLAP, s.dv), mn = at3(K_MIN, s.dv);
  const mu = at3(K_MU, s.dv), adh = at3(K_ADH, s.dv);
  const X = s.X, Y = s.Y, OX = s.OX, OY = s.OY;
  // through the air; a thing off the wall opens, one that lands folds up
  for (let j = 0; j < n; j++) {
    const t = d * GM + j, k = s.TK[t];
    let on = 0;
    for (let m = 0; m < k; m++) on |= s.NC[t * KM + m];
    s.TA[t] = on ? (s.TA[t] > 32 ? s.TA[t] - 32 : 0) : s.TA[t] < 239 ? s.TA[t] + 16 : 255;
    for (let m = 0; m < k; m++) {
      const q = t * KM + m;
      const kp = m === 0 ? keep : keep - flap;
      const vx = ((X[q] - OX[q]) * kp) >> 8, vy = ((Y[q] - OY[q]) * kp) >> 8;
      OX[q] = X[q];
      OY[q] = Y[q];
      X[q] += vx;
      Y[q] += vy + G;
      if (s.NC[q] && adh > 0) {
        // cloth that lay on the wall is held to it a little
        const lim = RW - s.TW[t];
        X[q] += ((X[q] * adh) / lim) | 0;
        Y[q] += ((Y[q] * adh) / lim) | 0;
      }
      s.NC2[q] = 0;
    }
  }
  // the paddles, where they are this tick
  const PUX = [0, 0, 0], PUY = [0, 0, 0];
  for (let p = 0; p < 3; p++) {
    PUX[p] = cosQ(A + p * 21845);
    PUY[p] = sinQ(A + p * 21845);
  }
  // each thing holds together, and folds no shorter than it may
  for (let j = 0; j < n; j++) {
    const t = d * GM + j, k = s.TK[t], L = s.TL[t], Lf = (L * mn) >> 8, Lm = Lf + (((L - Lf) * s.TA[t]) >> 8);
    for (let m = 0; m + 1 < k; m++) {
      const a = t * KM + m, b = a + 1;
      const dx = X[b] - X[a], dy = Y[b] - Y[a];
      let dd = isqrt(dx * dx + dy * dy);
      if (dd === 0) dd = 1;
      let e = 0;
      if (dd > L) e = dd - L;
      else if (dd < Lm) e = dd - Lm;
      else continue;
      const cx = ((dx * e) / (2 * dd)) | 0, cy = ((dy * e) / (2 * dd)) | 0;
      X[a] += cx;
      Y[a] += cy;
      X[b] -= cx;
      Y[b] -= cy;
    }
  }
  // things push each other away, those whose boxes meet
  for (let j = 0; j < n; j++) {
    const t = d * GM + j, k = s.TK[t], hw = s.TW[t];
    let x0 = X[t * KM], x1 = x0, y0 = Y[t * KM], y1 = y0;
    for (let m = 1; m < k; m++) {
      const x = X[t * KM + m], y = Y[t * KM + m];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    BX0[j] = x0 - hw;
    BX1[j] = x1 + hw;
    BY0[j] = y0 - hw;
    BY1[j] = y1 + hw;
  }
  for (let j = 0; j < n; j++) {
    const ta = d * GM + j, ka = s.TK[ta], wa = s.TW[ta];
    for (let j2 = j + 1; j2 < n; j2++) {
      if (BX0[j2] >= BX1[j] || BX0[j] >= BX1[j2] || BY0[j2] >= BY1[j] || BY0[j] >= BY1[j2]) continue;
      const tb = d * GM + j2, kb = s.TK[tb], wb = s.TW[tb];
      const rr = ((wa + wb) * 7) >> 3;
      for (let m = 0; m < ka; m++) {
        const a = ta * KM + m;
        for (let m2 = 0; m2 < kb; m2++) {
          const b = tb * KM + m2;
          let dx = X[b] - X[a], dy = Y[b] - Y[a];
          if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          let dd = isqrt(d2);
          if (dd === 0) {
            dx = 1;
            dd = 1;
          }
          const e = rr - dd;
          const cx = ((dx * e) / (2 * dd)) | 0, cy = ((dy * e) / (2 * dd)) | 0;
          X[a] -= cx;
          Y[a] -= cy;
          X[b] += cx;
          Y[b] += cy;
        }
      }
    }
  }
  // the paddles push what they meet round with them, and the wall holds it in
  for (let j = 0; j < n; j++) {
    const t = d * GM + j, k = s.TK[t], hw = s.TW[t];
    const lim = RW - hw;
    for (let m = 0; m < k; m++) {
      const q = t * KM + m;
      for (let p = 0; p < 3; p++) {
        const ux = PUX[p], uy = PUY[p];
        const sr = (X[q] * ux + Y[q] * uy) >> 14;
        if (sr <= RW - PH - hw) continue;
        const tq = (Y[q] * ux - X[q] * uy) >> 14;
        const reach = hw + PT;
        if (tq >= reach || tq <= -reach) continue;
        const side = tq > 0 ? 1 : tq < 0 ? -1 : OM >= 0 ? 1 : -1;
        const dq = side * reach - tq;
        X[q] += (-uy * dq) >> 14;
        Y[q] += (ux * dq) >> 14;
        if (side * OM > 0) {
          const pv = ((((sr * OM) >> 8) * 1608) >> 16);
          const vx = X[q] - OX[q], vy = Y[q] - OY[q];
          const vt = (vy * ux - vx * uy) >> 14;
          if (side > 0 ? vt < pv : vt > pv) {
            const dv = pv - vt;
            OX[q] -= (-uy * dv) >> 14;
            OY[q] -= (ux * dv) >> 14;
          }
        }
      }
      const x = X[q], y = Y[q];
      const d2 = x * x + y * y;
      if (d2 <= lim * lim) continue;
      let dd = isqrt(d2);
      if (dd === 0) dd = 1;
      const nx = ((x * 16384) / dd) | 0, ny = ((y * 16384) / dd) | 0;
      X[q] = (nx * lim) >> 14;
      Y[q] = (ny * lim) >> 14;
      const vx = X[q] - OX[q], vy = Y[q] - OY[q];
      let vr = (vx * nx + vy * ny) >> 14;
      let vt = (vy * nx - vx * ny) >> 14;
      if (vr > 0) vr = 0;
      const wv = (((lim * OM) >> 8) * 1608) >> 16;
      vt += ((wv - vt) * mu) >> 8;
      OX[q] = X[q] - ((vr * nx - vt * ny) >> 14);
      OY[q] = Y[q] - ((vr * ny + vt * nx) >> 14);
      s.NC2[q] = 1;
    }
  }
  for (let j = 0; j < n; j++) {
    const t = d * GM + j, k = s.TK[t];
    for (let m = 0; m < k; m++) s.NC[t * KM + m] = s.NC2[t * KM + m];
  }
}

function load(s, ni) {
  const n = NLOAD[ni];
  for (let d = 0; d < ND; d++) {
    for (let j = s.NA[d]; j < n; j++) {
      // dropped in at the top
      place(s, d, j, (rndi(s, 17) - 8) * 256, -10 * 256 + rndi(s, 4) * 256, rndi(s, 65536));
    }
    s.NA[d] = n;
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
  s.sv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.dv = cl(kv[2], -256, 256);
  s.rv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    tables(s);
    for (let d = 0; d < ND; d++) {
      for (let j = 0; j < GM; j++) pick(s, d, j);
      s.DIR[d] = rndi(s, 2) ? 1 : -1;
      s.SPD[d] = 236 + rndi(s, 41);
      s.RT[d] = 60 + ((at3(K_REV, s.rv) * rndi(s, 256)) >> 8);
      s.A[d] = rndi(s, 65536);
      const n = NLOAD[ni];
      for (let j = 0; j < n; j++) {
        // a heap at the bottom
        const a = 4096 + rndi(s, 8192);
        const rr = RW - 2048 - rndi(s, 2048);
        place(s, d, j, (cosQ(a) * rr) >> 14, (sinQ(a) * rr) >> 14, rndi(s, 65536));
      }
      s.NA[d] = n;
      s.OM[d] = (s.DIR[d] * at3(K_W, s.sv) * s.SPD[d]) >> 8;
    }
    s.ni = ni;
    for (let t = 0; t < WARM; t++) {
      drum(s, 0);
      drum(s, 1);
    }
  }
  if (ni !== s.ni) {
    s.ni = ni;
    load(s, ni);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    drum(s, 0);
    drum(s, 1);
  }
}

// ---- the picture ----

// a thing as one piece of cloth: every LED near any of its links, shaded by
// how near the nearest link runs, with the creases it was folded with
const LAX = new Int32Array(KM), LAY = new Int32Array(KM), LDX = new Int32Array(KM), LDY = new Int32Array(KM);
const LL2 = new Int32Array(KM), LIL = new Int32Array(KM);
const LX0 = new Int32Array(KM), LX1 = new Int32Array(KM), LY0 = new Int32Array(KM), LY1 = new Int32Array(KM);
// the LEDs of a drum's box that washing already covers this frame
const MASK = new Uint8Array(BW * BH);
function cloth(s, d, t, wet) {
  const FB = s.FB, RR = s.RR, LIT = s.LIT;
  const cy = CYS[d];
  const k = s.TK[t], q0 = t * KM;
  const hw = (s.TW[t] * (256 + ((s.TA[t] * at3(K_OPEN, s.dv)) >> 8))) >> 12, w2 = hw * hw;
  const step = s.TL[t] >> 4;
  // the links in 1/16 LED on the picture, and the box round them
  let x0 = 1 << 20, x1 = -(1 << 20), y0 = 1 << 20, y1 = -(1 << 20);
  for (let m = 0; m < k; m++) {
    const x = (CX * 256 + s.X[q0 + m]) >> 4, y = (cy * 256 + s.Y[q0 + m]) >> 4;
    LAX[m] = x;
    LAY[m] = y;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  for (let m = 0; m + 1 < k; m++) {
    const dx = LAX[m + 1] - LAX[m], dy = LAY[m + 1] - LAY[m];
    LDX[m] = dx;
    LDY[m] = dy;
    let l2 = dx * dx + dy * dy;
    if (l2 === 0) l2 = 1;
    LL2[m] = l2;
    let l = isqrt(l2);
    if (l === 0) l = 1;
    LIL[m] = (65536 / l) | 0;
    LX0[m] = (LAX[m] < LAX[m + 1] ? LAX[m] : LAX[m + 1]) - hw;
    LX1[m] = (LAX[m] > LAX[m + 1] ? LAX[m] : LAX[m + 1]) + hw;
    LY0[m] = (LAY[m] < LAY[m + 1] ? LAY[m] : LAY[m + 1]) - hw;
    LY1[m] = (LAY[m] > LAY[m + 1] ? LAY[m] : LAY[m + 1]) + hw;
  }
  x0 = (x0 - hw) >> 4;
  x1 = (x1 + hw) >> 4;
  y0 = (y0 - hw) >> 4;
  y1 = (y1 + hw) >> 4;
  const cr = (s.TC[t * 3] * wet) >> 8, cg = (s.TC[t * 3 + 1] * wet) >> 8, cb = (s.TC[t * 3 + 2] * wet) >> 8;
  const sc = STR[d];
  const sr = (sc[0] * wet) >> 8, sg = (sc[1] * wet) >> 8, sb = (sc[2] * wet) >> 8;
  const pat = s.TP[t], crease = s.TF[t];
  for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const by0 = y - cy + 32;
    if (by0 < 0 || by0 >= BH) continue;
    // the links this row crosses, and the LEDs between them on the glass
    const cyy = y * 16 + 8;
    let rx0 = 1 << 20, rx1 = -(1 << 20), lm = 0;
    for (let m = 0; m + 1 < k; m++) {
      if (cyy < LY0[m] || cyy > LY1[m]) continue;
      lm |= 1 << m;
      if (LX0[m] < rx0) rx0 = LX0[m];
      if (LX1[m] > rx1) rx1 = LX1[m];
    }
    if (lm === 0) continue;
    let xa = (rx0 + 7) >> 4, xb = (rx1 - 8) >> 4;
    if (xa < s.XS[by0]) xa = s.XS[by0];
    if (xb > s.XE[by0]) xb = s.XE[by0];
    for (let x = xa; x <= xb; x++) {
      const bi = by0 * BW + x;
      if (MASK[bi]) continue;
      let e2 = w2, along = 0, across = 0;
      const cx = x * 16 + 8;
      for (let m = 0; m + 1 < k; m++) {
        if (((lm >> m) & 1) === 0 || cx < LX0[m] || cx > LX1[m]) continue;
        const px = cx - LAX[m], py = cyy - LAY[m];
        const dx = LDX[m], dy = LDY[m];
        const dot = px * dx + py * dy;
        const ac = ((px * dy - py * dx) * LIL[m]) >> 16;
        let f;
        if (dot <= 0) f = px * px + py * py;
        else if (dot >= LL2[m]) {
          const qx = px - dx, qy = py - dy;
          f = qx * qx + qy * qy;
        } else f = ac * ac;
        if (f < e2) {
          e2 = f;
          along = m * step + ((dot * LIL[m]) >> 16);
          across = ac;
          break;
        }
      }
      if (e2 >= w2) continue;
      // round in the middle, darker to the edge
      let sh = e2 * 4 < w2 ? 256 : e2 * 5 < w2 * 3 ? 222 : 170;
      // a crease or two across it
      const ca = (along + (crease & 127)) & 127;
      if (ca < 3) sh -= 50;
      else if (ca < 6) sh += 16;
      let r = cr, g = cg, b = cb;
      if (pat !== 0) {
        let on = (along >> 5) & 1;
        if (pat === 2) on = ((along >> 6) ^ ((across + 1024) >> 6)) & 1;
        if (on) {
          r = sr;
          g = sg;
          b = sb;
        }
      }
      MASK[bi] = 1;
      sh = (sh * LIT[bi]) >> 8;
      const i = (y * W + x) * 3;
      const rr = (r * sh) >> 8, gg = (g * sh) >> 8, bb = (b * sh) >> 8;
      FB[i] = rr > 255 ? 255 : rr;
      FB[i + 1] = gg > 255 ? 255 : gg;
      FB[i + 2] = bb > 255 ? 255 : bb;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB, BASE = s.BASE, AR = s.AR, RR = s.RR, LIT = s.LIT, PAT = s.PAT;
  FB.set(BASE);
  const wet = at3(K_WET, s.dv), fog = at3(K_FOG, s.dv);
  for (let d = 0; d < ND; d++) {
    const cy = CYS[d];
    const ra = s.A[d] >> 8;
    // the drum, turning
    for (let by = 0; by < BH; by++) {
      const y = cy - 32 + by;
      if (y < 0 || y >= H) continue;
      for (let x = s.XS[by]; x <= s.XE[by]; x++) {
        const bi = by * BW + x;
        const r = RR[bi];
        const v = (PAT[r * 256 + ((AR[bi] - ra) & 255)] * LIT[bi]) >> 8;
        const i = (y * W + x) * 3;
        FB[i] = (v * 232) >> 8;
        FB[i + 1] = (v * 240) >> 8;
        FB[i + 2] = v;
      }
    }
    // the washing from the front back, what falls before what lies on the
    // wall, so each LED is shaded once
    MASK.fill(0);
    for (let pass = 1; pass >= 0; pass--) {
      for (let j = s.NA[d] - 1; j >= 0; j--) {
        const t = d * GM + j, k = s.TK[t];
        let on = 0;
        for (let m = 0; m < k; m++) on |= s.NC[t * KM + m];
        if ((on ? 0 : 1) !== pass) continue;
        cloth(s, d, t, wet);
      }
    }
    // the glass: the mist low on it, then its glare
    if (fog > 0) {
      for (let by = 28; by < BH; by++) {
        const y = cy - 32 + by;
        if (y < 0 || y >= H) continue;
        for (let x = s.XS[by]; x <= s.XE[by]; x++) {
          const f = (s.FOGW[by * BW + x] * fog) >> 8;
          if (f <= 0) continue;
          const i = (y * W + x) * 3;
          FB[i] += ((196 - FB[i]) * f) >> 8;
          FB[i + 1] += ((200 - FB[i + 1]) * f) >> 8;
          FB[i + 2] += ((206 - FB[i + 2]) * f) >> 8;
        }
      }
    }
    for (let k = 0; k < s.GLN; k++) {
      const bi = s.GLI[k];
      const y = cy - 32 + ((bi / BW) | 0);
      if (y < 0 || y >= H) continue;
      const i = (y * W + (bi & 63)) * 3;
      const gl = s.GLV[k];
      const r = FB[i] + gl, g = FB[i + 1] + gl, b = FB[i + 2] + gl;
      FB[i] = r > 255 ? 255 : r;
      FB[i + 1] = g > 255 ? 255 : g;
      FB[i + 2] = b > 255 ? 255 : b;
    }
    // the lamp on the strip: green while the drum turns, amber while it waits
    const lx = d === 0 ? 8 : 54;
    const turning = s.PZ[d] === 0;
    for (let y = 63; y <= 64; y++) {
      for (let x = lx; x <= lx + 1; x++) {
        const i = (y * W + x) * 3;
        FB[i] = turning ? 40 : 250;
        FB[i + 1] = turning ? 220 : 150;
        FB[i + 2] = turning ? 90 : 20;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
