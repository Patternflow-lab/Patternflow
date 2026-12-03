// ===== Patternflow pattern =====
// Title:   Wire Bonder
// Family:  wirebond
// Idea:    A strip of semiconductor packages passes under a ring-lit microscope while a wire bonder stitches the die in view pad after pad, a gold ball on each pad and a loop of gold wire arcing out to a wedge on its lead finger, until the fan is complete, dark epoxy floods across from one side and sweeps the arcs over, and the strip moves on to the next die, which has another size, pad layout and bonding order.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Thermosonic ball-wedge wire bonding with gold wire, in production since the 1970s (from memory), and wire sweep in transfer moulding; the strip, the layouts and the drawing original, pattern round 338
// Round:   338
// ===============================
// @matrix 64x128
// @knobs Package=0..4, Loop=0..4, Pitch=-1..1, Sweep=0..1
//
// Knob 1: Package. What is being bonded, rounded to a step: 0, the opening, a quad flat package (silver-tipped copper lead fingers on four sides fanning out to a dambar, the die on a silver paddle, a long radial fan of wires); 1 a ball-grid substrate (green solder mask, gold fingers in two staggered rows inside a bond window, traces running out to vias, wires alternately short and long); 2 stacked dies on a blue substrate (a small die on a bigger one, short low arcs from the lower die and long tall arcs from the upper die passing over them); 3 chip on board (a small die in the middle of a pale ceramic board, a few long wires twisting out to a ring of round gold pads inside a dam ring); 4 a power device on a copper tab (a big die with a metal top, two to five wide flat gold ribbons to the source post and one thin gate wire).
// Knob 2: Loop. The loop profile: 0 low flat loops 1.6 LED high that hug the surface, nearly straight from above with almost no shadow; 2, the opening, standard arcs 5 LED high that rise steeply from the ball and bow upward in the slightly tilted view; 4 tall loops 12 LED high that sag in the middle, bow far up and throw long shadows across the fingers. Taller loops also sweep further in the flow.
// Knob 3: Pitch. The pad pitch on the die: 6 LED at -1 (a sparse fan, about a third of the wires), 4 LED at 0, the opening, 3 LED at 1 (a dense fan, half as many wires again); the lead fingers, rows and ring pads follow the pads.
// Knob 4: Sweep. How hard the epoxy is pushed in: the flow front runs at 22 LED a second at 0 and 40 at 1, its edge goes from nearly straight to a ragged fingered front, and each wire it passes is bent sideways by up to 2.4 LED at 0.06, the opening, and 10 LED at 1 (times its length and loop height), so the arcs curve over, touch their neighbours with a spark and stay swept in the moulded parts above.
//
// The strip. Units 64 LED apart move up the panel; the die being bonded sits in the lower middle, the moulded part before it shows above (its body dark, glossy, the swept wires showing through dimly), the next bare die waits below. Each new unit takes one 32-bit draw that seeds its whole layout: die size and offset, which sides carry pads and which pads are missing, the die's block texture, a quarter-turn rotation, the flow direction (one of eight) and the bonding order (clockwise or back, from any pad, in order or every other pad first; lower tier first on stacked dies).
//
// The bond. The capillary is a small bright ring: it travels to the pad, a flame-off spark makes the ball and it bonds, it pays out the loop to the finger and it stitches the crescent wedge, 0.42 s a wire. The loop's height is drawn three ways: the view is tilted so the arc bows upward by 0.42 of its height, its shadow falls away from a side lamp that circles once in 110 s, and the ring light makes a highlight where the wire's slope matches its angle, which drifts on a 29 s clock so the highlights slide along the arcs. A broad reflection of the ring light, its size and centre drifting on 37, 53 and 70 s clocks, glides over the silicon, the metal and the epoxy.
//
// The device twin, wire-bonder.h, draws the same frames: everything below is integer arithmetic on tables built at load, the clocks count microseconds, and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const N = W * H;
const OFF0 = 20; // the strip settles with the bonded unit's centre on row 76
const MAXW = 64;
const IDX_US = 1500000;
const TRV = 120000, BALL = 60000, LOOP = 180000, WEDGE = 60000, WIRE = 420000;
const PAUSE = 400000, CURE = 700000;
const FXS = [256, 181, 0, -181, -256, -181, 0, 181];
const FYS = [0, 181, 256, 181, 0, -181, -256, -181];

function isqrt(n) {
  let r = 0, b = 1 << 30;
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
// sine in Q14, 1024 steps a turn (Bhaskara's rational form, integers only)
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  SIN[i] = Math.floor((262144 * p) / (1310720 - 4 * p));
  SIN[i + 512] = -SIN[i];
}
// a wire's cross-section by squared distance (Q4 squared, over 8): full to 0.5 LED, none past 1.375
const COV = new Uint8Array(64);
for (let k = 0; k < 64; k++) {
  const d = isqrt(k * 2048);
  COV[k] = d <= 128 ? 255 : d >= 352 ? 0 : (((352 - d) * 255) / 224) | 0;
}
// the ring light's reflection across its radius, quarter LED steps
const RB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = 576 - (i - 128) * (i - 128);
  RB[i] = t <= 0 ? 0 : ((t * t * 255) / 331776) | 0;
}
// three loop shapes, height over the chord in Q8 at 65 points from ball to wedge: low and flat, standard, tall with a sag
const SHP = [[0, 0, 5, 256, 40, 256, 64, 0], [0, 0, 18, 256, 64, 0], [0, 0, 9, 256, 32, 184, 46, 200, 64, 0]];
const BS = new Int32Array(195);
for (let k = 0; k < 3; k++) {
  const p = SHP[k];
  for (let j = 0; j <= 64; j++) {
    let i = 0;
    while (p[i + 2] < j) i += 2;
    const s = (((j - p[i]) * 256) / (p[i + 2] - p[i])) | 0;
    const e = i === 0 ? (s * (512 - s)) >> 8 : (s * s * (768 - 2 * s)) >> 16;
    BS[k * 65 + j] = p[i + 1] + (((p[i + 3] - p[i + 1]) * e) >> 8);
  }
}
const SWB = new Int32Array(65); // how far along the wire the flow bends it
for (let j = 0; j <= 64; j++) SWB[j] = (j * (64 - j)) >> 2;
const WAVE = new Int32Array(64); // the flow front's edge, Q8
for (let i = 0; i < 64; i++) WAVE[i] = (((SIN[(i * 16) & 1023] * 2 + SIN[(i * 48 + 100) & 1023]) / 3) | 0) >> 6;
// gold from its diffuse colour to the near-white of a highlight
const GOLD = new Uint8Array(768);
for (let s = 0; s < 256; s++) {
  GOLD[s * 3] = 168 + (((255 - 168) * s) >> 8);
  GOLD[s * 3 + 1] = 122 + (((240 - 122) * s) >> 8);
  GOLD[s * 3 + 2] = 42 + (((180 - 42) * s) >> 8);
}
// materials, dark (shade 0) and light (shade 15) and how much ring light they mirror;
// 0 ground, 1 second ground, 2 trace, 3 lead finger belong to the package
const MATS = [
  110, 110, 118, 215, 215, 222, 150, // 4 silver plating
  84, 84, 92, 168, 168, 178, 120, // 5 paddle, solder
  54, 46, 78, 126, 114, 160, 210, // 6 silicon
  64, 56, 90, 146, 134, 182, 210, // 7 upper die
  118, 116, 126, 206, 206, 214, 160, // 8 aluminium pad
  14, 13, 16, 44, 40, 42, 20, // 9 hole, gap
  92, 70, 54, 188, 146, 112, 120, // 10 strip rail
  118, 118, 126, 222, 222, 228, 150, // 11 lead post
  116, 116, 128, 196, 196, 208, 170, // 12 power die metal
  140, 104, 40, 232, 190, 96, 140, // 13 gold pad
];
const PKGM = [
  [58, 58, 66, 104, 104, 116, 40, 30, 30, 36, 60, 60, 70, 30, 0, 0, 0, 0, 0, 0, 0, 104, 64, 48, 198, 132, 104, 130],
  [10, 44, 24, 28, 94, 52, 90, 40, 44, 26, 86, 90, 54, 40, 20, 74, 40, 44, 126, 72, 90, 150, 112, 40, 236, 190, 92, 140],
  [10, 20, 52, 28, 46, 106, 90, 36, 38, 46, 78, 82, 96, 40, 20, 40, 88, 40, 72, 144, 90, 156, 98, 48, 236, 168, 98, 140],
  [96, 94, 86, 152, 150, 140, 50, 64, 62, 60, 112, 110, 108, 60, 118, 118, 124, 182, 182, 188, 90, 0, 0, 0, 0, 0, 0, 0],
  [92, 58, 44, 176, 118, 92, 120, 40, 40, 46, 70, 70, 80, 30, 108, 108, 116, 170, 170, 178, 120, 84, 52, 40, 160, 104, 82, 110],
];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a unit's layout comes from its own xorshift stream
let R = 1, TX = 0, TY = 0;
const rn = () => {
  R ^= R << 13;
  R >>>= 0;
  R ^= R >>> 17;
  R ^= R << 5;
  R >>>= 0;
  return R;
};
const ri = (n) => ((rn() >>> 16) * n) >>> 16;
function hsh(x, y, s) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ s;
  h = Math.imul(h ^ (h >>> 13), 1540483477);
  return (h ^ (h >>> 15)) >>> 0;
}
// side-local (along a, out r) to canonical, and back; side 0 top, 1 right, 2 bottom, 3 left
function toC(s, a, r) {
  if (s === 0) { TX = a; TY = -r; } else if (s === 1) { TX = r; TY = a; } else if (s === 2) { TX = -a; TY = r; } else { TX = -r; TY = -a; }
}
function toS(s, x, y) {
  if (s === 0) { TX = x; TY = -y; } else if (s === 1) { TX = y; TY = x; } else if (s === 2) { TX = -x; TY = y; } else { TX = -y; TY = -x; }
}
function rotq(r, x, y) {
  if (r === 0) { TX = x; TY = y; } else if (r === 1) { TX = -y; TY = x; } else if (r === 2) { TX = -x; TY = -y; } else { TX = y; TY = -x; }
}

// one build's scratch, canonical Q4 coordinates from the unit's centre
const PX = new Int32Array(MAXW), PY = new Int32Array(MAXW), PSd = new Int32Array(MAXW), PSl = new Int32Array(MAXW), PT = new Int32Array(MAXW);
const FS = new Int32Array(MAXW), FA = new Int32Array(MAXW), FR = new Int32Array(MAXW), FDX = new Int32Array(MAXW), FDY = new Int32Array(MAXW);
const QF = new Int32Array(128), QN = new Int32Array(8);
const WA = new Int32Array(MAXW * 4), WF = new Int32Array(MAXW), WZ = new Int32Array(MAXW);
const BK = new Int32Array(40);
let MIR = 0, EH = 0, ECX = 0, ECY = 0, GAP = 80, TIP = 96, nP = 0, nF = 0, nW = 0, nB = 0, DCX = 0, DCY = 0, DHX = 0, DHY = 0, UCX = 0, UCY = 0, UHX = 0, UHY = 0, RIN = 0, RR = 0, YP = 0, BRAD = 0;

function pads(cx, cy, hx, hy, pitch, mask, tier, skip) {
  for (let s = 0; s < 4; s++) {
    const hs = s & 1 ? hy : hx, dr = s & 1 ? hx : hy;
    toS(s, cx, cy);
    const ac = TX, rc = TY, L = 2 * hs - 96;
    const n = L < 0 ? 1 : ((L / pitch) | 0) + 1;
    const on = (mask >> s) & 1;
    QN[tier * 4 + s] = n;
    if (!on) continue;
    for (let i = 0; i < n; i++) {
      const v = rn();
      if (v >>> 16 < skip && n > 1) continue;
      toC(s, ac - (((n - 1) * pitch) >> 1) + i * pitch, rc + dr - 24);
      if (nP < MAXW) {
        PX[nP] = TX; PY[nP] = TY; PSd[nP] = s; PSl[nP] = i; PT[nP] = tier; nP++;
      }
    }
  }
}

function blocks(cx, cy, hx, hy) {
  nB = 1;
  BK[0] = cx - hx + 56; BK[1] = cy - hy + 56; BK[2] = cx + hx - 56; BK[3] = cy + hy - 56; BK[4] = ri(5);
  for (let k = 0; k < 5; k++) {
    const j = ri(nB), f = 77 + ri(103), t = ri(5), b = j * 5, o = nB * 5;
    const w = BK[b + 2] - BK[b], h = BK[b + 3] - BK[b + 1];
    if (w >= h && w > 160) {
      const m = BK[b] + ((w * f) >> 8);
      BK[o] = m; BK[o + 1] = BK[b + 1]; BK[o + 2] = BK[b + 2]; BK[o + 3] = BK[b + 3]; BK[o + 4] = t;
      BK[b + 2] = m;
      nB++;
    } else if (h > 160) {
      const m = BK[b + 1] + ((h * f) >> 8);
      BK[o] = BK[b]; BK[o + 1] = m; BK[o + 2] = BK[b + 2]; BK[o + 3] = BK[b + 3]; BK[o + 4] = t;
      BK[b + 3] = m;
      nB++;
    }
  }
}

// a die's material at (x, y), or -1 off it; m is the silicon's material, tex whether it carries the blocks
function dieMat(x, y, cx, cy, hx, hy, m, tex, h) {
  const ex = hx - Math.abs(x - cx), ey = hy - Math.abs(y - cy);
  if (ex <= 0 || ey <= 0) return -1;
  const e = ex < ey ? ex : ey;
  if (e <= 16) return m * 16 + 12;
  if (e <= 56) {
    for (let k = 0; k < nP; k++) if (Math.abs(x - PX[k]) < 17 && Math.abs(y - PY[k]) < 17) return 8 * 16 + 12;
    return m * 16 + 9;
  }
  if (!tex) return m * 16 + ((y >> 4) & 1 ? 9 : 7);
  for (let j = 0; j < nB; j++) {
    const b = j * 5;
    if (x < BK[b] || x >= BK[b + 2] || y < BK[b + 1] || y >= BK[b + 3]) continue;
    if (x - BK[b] < 16 || BK[b + 2] - x <= 16 || y - BK[b + 1] < 16 || BK[b + 3] - y <= 16) return m * 16 + 4;
    const t = BK[b + 4], xl = x >> 4, yl = y >> 4;
    const s = t === 0 ? 8 + (h & 1) : t === 1 ? (yl & 1 ? 10 : 7) : t === 2 ? (xl & 1 ? 10 : 7) : t === 3 ? (xl & yl & 1 ? 12 : 7) : 5 + (h & 1);
    return m * 16 + s;
  }
  return m * 16 + 8;
}

function matAt(pkg, x, y, ly, h, seed) {
  if (ly < 2 || ly > 61) return pkg === 0 || pkg === 4 ? 10 * 16 + (ly === 0 || ly === 63 ? 5 : 11) : 15;
  let m;
  if (pkg === 2) {
    m = dieMat(x, y, UCX, UCY, UHX, UHY, 7, 1, h);
    if (m < 0) m = dieMat(x, y, DCX, DCY, DHX, DHY, 6, 0, h);
    if (m >= 0) return m;
  } else if (pkg !== 4) {
    m = dieMat(x, y, DCX, DCY, DHX, DHY, 6, 1, h);
    if (m >= 0) return m;
  }
  if (pkg === 0) {
    if (Math.abs(x - DCX) < DHX + 32 && Math.abs(y - DCY) < DHY + 32) return 5 * 16 + 10;
    const ax = Math.abs(x), ay = Math.abs(y);
    let s, a, r;
    if (ay >= ax) { s = y < 0 ? 0 : 2; a = y < 0 ? x : -x; r = ay; } else { s = x > 0 ? 1 : 3; a = x > 0 ? y : -y; r = ax; }
    if (r >= 464) return 3 * 16 + 9;
    if (r >= RIN) {
      const q = ((a * 256) / r) | 0;
      let dm = 99999;
      for (let k = 0; k < QN[s]; k++) {
        const d = Math.abs(q - QF[s * 32 + k]);
        if (d < dm) dm = d;
      }
      const dist = (dm * r) >> 8, hw = 15 + (((r - RIN) * 44) >> 8);
      if (dist < hw) return (r < RIN + TIP ? 4 : 3) * 16 + 13 - (((dist * 7) / hw) | 0);
    }
    return 5 + (h & 3);
  }
  if (pkg === 1 || pkg === 2) {
    const dx = x - DCX, dy = y - DCY, ex = Math.abs(dx) - DHX, ey = Math.abs(dy) - DHY;
    const s = ey >= ex ? (dy < 0 ? 0 : 2) : dx > 0 ? 1 : 3;
    toS(s, dx, dy);
    const a = TX, rr = TY - (s & 1 ? DHX : DHY);
    for (let k = 0; k < nF; k++) {
      if (FS[k] !== s) continue;
      const da = Math.abs(a - FA[k]), dr = rr - FR[k];
      if (da < 16 && dr < 24 && dr > -24) return 3 * 16 + 13 - (Math.abs(dr) >> 3);
    }
    if ((ex > ey ? ex : ey) < GAP + 136) return 16 + 6 + (h & 3);
    for (let k = 0; k < nF; k++) {
      if (FS[k] !== s) continue;
      const da = a - FA[k], rv = FR[k] + 176, dv = rr - rv;
      if (da < 28 && da > -28 && dv < 28 && dv > -28) {
        const d2 = da * da + dv * dv;
        if (d2 < 144) return 9 * 16 + 2;
        if (d2 < 676) return 13 * 16 + 9;
      }
      if (da < 14 && da > -14 && rr > FR[k] && rr < rv) return 2 * 16 + 10;
    }
    return 6 + (h & 3);
  }
  if (pkg === 3) {
    for (let k = 0; k < nF; k++) {
      const dx = x - FA[k], dy = y - FR[k], d2 = dx * dx + dy * dy;
      if (d2 < 900) return 13 * 16 + 13 - (d2 >> 7);
      if ((dx * FDX[k] + dy * FDY[k]) >> 8 > 0) {
        const p = (dx * FDY[k] - dy * FDX[k]) >> 8;
        if (p < 14 && p > -14) return 2 * 16 + 10;
      }
    }
    const d2 = x * x + y * y;
    if (d2 > (BRAD - 24) * (BRAD - 24) && d2 < (BRAD + 8) * (BRAD + 8)) return 16 + 8 + (h & 3);
    return 5 + (h & 3);
  }
  // power device: the dies, their solder, the posts and the brushed copper tab
  if (MIR) x = -x;
  const fx = EH - Math.abs(x - ECX), fy = EH - Math.abs(y - ECY);
  if (fx > 0 && fy > 0) {
    const e = fx < fy ? fx : fy;
    return e <= 16 ? 6 * 16 + 12 : e <= 32 ? 6 * 16 + 6 : 12 * 16 + 10;
  }
  if (EH && fx > -24 && fy > -24) return 5 * 16 + 8;
  const ex = DHX - Math.abs(x - DCX), ey = DHY - Math.abs(y - DCY);
  if (ex > 0 && ey > 0) {
    const e = ex < ey ? ex : ey;
    if (e <= 16) return 6 * 16 + 12;
    if (e <= 32) return 6 * 16 + 6;
    if (Math.abs(x - (DCX - DHX + 64)) < 32 && Math.abs(y - (DCY + DHY - 64)) < 32) return 8 * 16 + 12;
    return 12 * 16 + ((x >> 4) % 3 === 0 || (y >> 4) % 3 === 0 ? 8 : 12);
  }
  if (ex > -24 && ey > -24) return 5 * 16 + 8;
  if (y >= YP - 32) {
    const inG = x >= -432 && x < -304, inM = x >= -208 && x < -64, inS = x >= 16 && x < 432;
    if (y < YP) return inM ? 7 + (hsh(0, y >> 4, seed) & 3) : 16 + 4;
    if (inG || inM || inS) return y < YP + 160 ? 11 * 16 + 9 : 3 * 16 + 9 + (hsh(0, y >> 4, seed) & 3);
    return 16 + 4;
  }
  return 6 + (hsh(0, y >> 4, seed) & 3) + ((h >> 5) & 1);
}

function newState() {
  const M = 4 * MAXW;
  return {
    init: 0, pkg: -1, lq: -1, pitch: 0, sq: 61,
    seed: new Uint32Array(4), made: new Uint8Array(4), ust: new Uint8Array(4), mat: new Uint8Array(4 * 4096),
    n: new Int32Array(4), ord: new Uint8Array(M), rot: new Int32Array(4), dcx: new Int32Array(4), dcy: new Int32Array(4),
    wax: new Int32Array(M), way: new Int32Array(M), wbx: new Int32Array(M), wby: new Int32Array(M), wln: new Int32Array(M),
    whf: new Int32Array(M), wam: new Int32Array(M), wnx: new Int32Array(M), wny: new Int32Array(M), wum: new Int32Array(M),
    wvm: new Int32Array(M), we: new Int32Array(M), wz: new Int32Array(M), wfl: new Int32Array(M),
    bcx: new Int32Array(4), bcy: new Int32Array(4), bhx: new Int32Array(4), bhy: new Int32Array(4), brd: new Int32Array(4),
    fx: new Int32Array(4), fy: new Int32Array(4), uh: new Int32Array(4), uend: new Int32Array(4), wph: new Int32Array(4),
    b0: 0, phase: 1, pt: 0, done: 0, bp: 0, off: OFF0, F: 0, Facc: 0,
    c1: 0x1234567, c2: 0x9e3779b9, c3: 0x7f4a7c15, c4: 0x2545f491, c5: 0x6a09e667, c6: 0, c7: 0x3c6ef372, c8: 0x510e527f,
    spx: new Int32Array(8), spy: new Int32Array(8), spl: new Int32Array(8), spn: 0,
    PB: new Uint8Array(768), PAL: new Uint8Array(768), SPW: new Uint8Array(16), PROF: new Int32Array(65), HL: 80, SPECT: new Uint8Array(64),
    WV: new Uint8Array(N), WS: new Uint8Array(N), SH: new Uint8Array(N), AD: new Uint8Array(N),
  };
}

function buildPal(S, pkg) {
  for (let m = 0; m < 16; m++) {
    const c = m < 4 ? PKGM[pkg] : MATS, o = m < 4 ? m * 7 : (m - 4) * 7;
    for (let s = 0; s < 16; s++)
      for (let k = 0; k < 3; k++) S.PB[(m * 16 + s) * 3 + k] = m < 14 ? c[o + k] + ((((c[o + 3 + k] - c[o + k]) * s) / 15) | 0) : 0;
    S.SPW[m] = m < 14 ? c[o + 6] : 0;
  }
}

function buildProf(S, lq) {
  const a = lq <= 128 ? 0 : 65, w = lq <= 128 ? lq * 2 : (lq - 128) * 2;
  for (let j = 0; j <= 64; j++) S.PROF[j] = BS[a + j] + (((BS[a + 65 + j] - BS[a + j]) * w) >> 8);
  S.HL = lq <= 128 ? 20 + ((60 * lq) >> 7) : 80 + ((112 * (lq - 128)) >> 7);
}

// a unit's layout from its seed, the package and the pitch: the material map and the wires
function build(S, u) {
  const pkg = S.pkg, pitch = S.pitch, seed = S.seed[u], lq = S.lq;
  GAP = lq <= 128 ? 32 + ((lq * 48) >> 7) : 80 + (((lq - 128) * 96) >> 7);
  R = seed ^ 0x2545f491;
  if (R === 0) R = 1;
  const rot = ri(4), fd = ri(8), wph = ri(64), va = ri(256);
  TIP = 48 + (va & 15) * 10;
  nP = 0; nF = 0; nW = 0;
  let bxc = 0, byc = 0, bhx = 400, bhy = 400, brd = 0, tw = 0;
  if (pkg === 2) {
    DHX = 192 + ri(49); DHY = 192 + ri(49); DCX = ri(33) - 16; DCY = ri(33) - 16;
    UHX = DHX - 64 - ri(33); UHY = DHY - 64 - ri(33); UCX = DCX + ri(33) - 16; UCY = DCY + ri(33) - 16;
  } else if (pkg === 3) {
    DHX = 96 + ri(49); DHY = DHX + ri(33) - 16; DCX = ri(49) - 24; DCY = ri(49) - 24;
  } else if (pkg === 4) {
    DHX = 160 + ri(97); DHY = 128 + ri(65); DCX = ri(65) - 32; DCY = -48 - ri(81);
  } else {
    DHX = 128 + ri(81 - pkg * 16); DHY = 128 + ri(81 - pkg * 16); DCX = ri(65) - 32; DCY = ri(65) - 32;
  }
  let mask = 15;
  for (let s = 0; s < 4; s++) if (ri(8) === 0) mask &= ~(1 << s);
  if (mask === 0 || mask === 1 || mask === 2 || mask === 4 || mask === 8) mask = 15;
  if (pkg === 2) {
    blocks(UCX, UCY, UHX, UHY);
    pads(DCX, DCY, DHX, DHY, pitch, mask, 0, 5000);
    pads(UCX, UCY, UHX, UHY, pitch, 15, 1, 5000);
  } else if (pkg === 3) {
    blocks(DCX, DCY, DHX, DHY);
    pads(DCX, DCY, DHX, DHY, (pitch * 7) >> 2, 15, 0, 0);
  } else if (pkg !== 4) {
    blocks(DCX, DCY, DHX, DHY);
    pads(DCX, DCY, DHX, DHY, pitch, mask, 0, 8000);
  }
  if (pkg === 0) {
    const qm = 176 + (va >> 4) * 4;
    RIN = (Math.abs(DCX) + DHX > Math.abs(DCY) + DHY ? Math.abs(DCX) + DHX : Math.abs(DCY) + DHY) + GAP;
    RIN = RIN > 400 ? 400 : RIN;
    for (let s = 0; s < 4; s++) {
      const n = QN[s];
      for (let i = 0; i < n; i++) QF[s * 32 + i] = n === 1 ? 0 : -qm + (((2 * qm * i) / (n - 1)) | 0);
    }
    for (let k = 0; k < nP; k++) {
      toC(PSd[k], (QF[PSd[k] * 32 + PSl[k]] * (RIN + 32)) >> 8, RIN + 32);
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = TX; WA[k * 4 + 3] = TY; WF[k] = 0; WZ[k] = 24;
    }
    nW = nP;
  } else if (pkg === 1 || pkg === 2) {
    for (let k = 0; k < nP; k++) {
      const s = PSd[k], up = PT[k];
      toS(s, PX[k] - DCX, PY[k] - DCY);
      const row = pkg === 1 ? PSl[k] & 1 : up;
      const af = (TX * (pkg === 2 ? (up ? 360 : 280) : row ? 330 : 290)) >> 8;
      const rd = pkg === 2 ? (up ? GAP + 88 : GAP - 8) : row ? GAP + 80 : GAP;
      FS[nF] = s; FA[nF] = af; FR[nF] = rd; nF++;
      toC(s, af, (s & 1 ? DHX : DHY) + rd);
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = TX + DCX; WA[k * 4 + 3] = TY + DCY;
      WF[k] = up ? 2 : 0; WZ[k] = up ? 48 : 24;
    }
    nW = nP;
    bhx = (DHX > DHY ? DHX : DHY) + GAP + 152;
    bhx = bhy = bhx > 476 ? 476 : bhx;
  } else if (pkg === 3) {
    RR = 240 + ri(49) + GAP;
    RR = RR > 424 ? 424 : RR;
    tw = ri(161) - 80;
    const c = SIN[(tw + 256) & 1023], sn = SIN[tw & 1023];
    for (let k = 0; k < nP; k++) {
      const vx = PX[k] - DCX, vy = PY[k] - DCY, L = isqrt(vx * vx + vy * vy) || 1;
      const ux = ((vx * 256) / L) | 0, uy = ((vy * 256) / L) | 0;
      const rx = (ux * c - uy * sn) >> 14, ry = (ux * sn + uy * c) >> 14;
      FA[k] = (RR * rx) >> 8; FR[k] = (RR * ry) >> 8; FDX[k] = rx; FDY[k] = ry;
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = FA[k]; WA[k * 4 + 3] = FR[k]; WF[k] = 0; WZ[k] = 20;
    }
    nF = nW = nP;
    BRAD = RR + 72;
    bhx = bhy = BRAD;
    brd = 1;
  } else {
    MIR = ri(2);
    EH = ri(2) ? 80 + ri(33) : 0;
    if (EH) {
      DHX = DHX > 176 ? 176 : DHX;
      DCX = -208 + ri(33);
      ECX = DCX + DHX + 48 + EH;
      ECY = DCY + DHY - EH;
    }
    YP = DCY + DHY + GAP + 48;
    let nr = (((2 * DHX - 96) / ((pitch * 5) >> 1)) | 0) + ri(2);
    nr = nr < 1 ? 1 : nr > 5 ? 5 : nr;
    const span = 2 * DHX - 224, gate = ri(2), bx1 = EH ? 200 : 368;
    if (gate) {
      WA[0] = DCX - DHX + 64; WA[1] = DCY + DHY - 64; WA[2] = -368; WA[3] = YP + 56; WF[0] = 0; WZ[0] = 20; nW = 1;
    }
    for (let k = 0; k < nr; k++) {
      const o = nW * 4;
      WA[o] = nr === 1 ? DCX : DCX - DHX + 112 + ((k * span) / (nr - 1) | 0);
      WA[o + 1] = DCY + 24;
      WA[o + 2] = nr === 1 ? (80 + bx1) >> 1 : 80 + ((k * (bx1 - 80)) / (nr - 1) | 0);
      WA[o + 3] = YP + 72;
      WF[nW] = 1; WZ[nW] = 20; nW++;
    }
    if (EH) {
      const o = nW * 4;
      WA[o] = ECX; WA[o + 1] = ECY; WA[o + 2] = 352; WA[o + 3] = YP + 72; WF[nW] = 1; WZ[nW] = 20; nW++;
    }
    if (!gate) {
      const o = nW * 4;
      WA[o] = DCX - DHX + 64; WA[o + 1] = DCY + DHY - 64; WA[o + 2] = -368; WA[o + 3] = YP + 56; WF[nW] = 0; WZ[nW] = 20; nW++;
    }
    if (MIR) for (let k = 0; k < nW; k++) { WA[k * 4] = -WA[k * 4]; WA[k * 4 + 2] = -WA[k * 4 + 2]; }
    const top = DCY - DHY - 48, bot = YP + 144;
    byc = (top + bot) >> 1; bhy = (bot - top) >> 1; bhx = 448;
  }

  // the material map, through the unit's quarter turn
  const inv = (4 - rot) & 3, mb = u * 4096;
  for (let ly = 0; ly < 64; ly++)
    for (let lx = 0; lx < 64; lx++) {
      rotq(inv, lx * 16 - 504, ly * 16 - 504);
      S.mat[mb + ly * 64 + lx] = matAt(pkg, TX, TY, ly, hsh(lx >> 1, ly >> 1, seed), seed);
    }

  // the body and the flow, in the panel's frame
  rotq(rot, bxc, byc);
  const BX = TX + 512, BY = TY + 512, Bhx = rot & 1 ? bhy : bhx, Bhy = rot & 1 ? bhx : bhy;
  const fx = FXS[fd], fy = FYS[fd];
  const uh = brd ? bhx : (Bhx * Math.abs(fx) + Bhy * Math.abs(fy)) >> 8;
  S.bcx[u] = BX; S.bcy[u] = BY; S.bhx[u] = Bhx; S.bhy[u] = Bhy; S.brd[u] = brd;
  S.fx[u] = fx; S.fy[u] = fy; S.uh[u] = uh; S.uend[u] = 2 * uh + 96; S.wph[u] = wph; S.rot[u] = rot;
  rotq(rot, DCX, DCY);
  S.dcx[u] = TX + 512; S.dcy[u] = TY + 512;

  // the wires, in the panel's frame
  const b = u * MAXW;
  for (let k = 0; k < nW; k++) {
    const w = b + k;
    rotq(rot, WA[k * 4], WA[k * 4 + 1]);
    const ax = TX + 512, ay = TY + 512;
    rotq(rot, WA[k * 4 + 2], WA[k * 4 + 3]);
    const bx = TX + 512, by = TY + 512, dx = bx - ax, dy = by - ay;
    let L = isqrt(dx * dx + dy * dy);
    L = L < 16 ? 16 : L;
    const rib = WF[k] & 1;
    let lf = L < 96 ? 96 : L > 576 ? 576 : L;
    let hf = 166 + ((90 * lf) / 320 | 0);
    if (WF[k] & 2) hf = (hf * 336) >> 8;
    if (rib) hf >>= 1;
    let am = (L * 256) / 288 | 0;
    am = am < 102 ? 102 : am > 435 ? 435 : am;
    if (rib) am = (am * 90) >> 8;
    am = (am * (154 + ((hf * 102) >> 8))) >> 8;
    const ux = ((dx * 256) / L) | 0, uy = ((dy * 256) / L) | 0, dot = (fx * ux + fy * uy) >> 8;
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    S.wax[w] = ax; S.way[w] = ay; S.wbx[w] = bx; S.wby[w] = by; S.wln[w] = L; S.whf[w] = hf; S.wam[w] = am;
    S.wnx[w] = fx - ((dot * ux) >> 8); S.wny[w] = fy - ((dot * uy) >> 8);
    S.wum[w] = (((mx - BX) * fx + (my - BY) * fy) >> 8) + uh;
    S.wvm[w] = (-(mx - BX) * fy + (my - BY) * fx) >> 8;
    S.we[w] = S.ust[u] === 3 ? 256 : 0;
    S.wz[w] = WZ[k];
    let fl = rib;
    if (k + 1 < nW && pkg !== 4 && pkg !== 3 && PSd[k + 1] === PSd[k] && PT[k + 1] === PT[k] && PSl[k + 1] - PSl[k] <= 2) fl |= 2;
    if (pkg === 4 && rib && k + 1 < nW && WF[k + 1] & 1) fl |= 2;
    S.wfl[w] = fl;
  }
  S.n[u] = nW;

  // the bonding order: in turn round the die from a random pad, either way, or every other pad first; tier by tier
  const mode = ri(3), dir = ri(2);
  let n0 = 0;
  while (n0 < nW && !(WF[n0] & 2)) n0++;
  let pos = 0;
  for (let t = 0; t < 2; t++) {
    const lo = t ? n0 : 0, hi = t ? nW : n0, cnt = hi - lo;
    const st = ri(cnt > 0 ? cnt : 1), half = (cnt + 1) >> 1;
    for (let k = 0; k < cnt; k++) {
      const idx = mode === 2 ? (k < half ? 2 * k : 2 * (k - half) + 1) : k;
      S.ord[b + pos++] = lo + ((st + (dir ? idx : cnt - idx)) % cnt);
    }
  }
}

function newUnit(S, u, state) {
  S.seed[u] = rnd32();
  S.made[u] = 1;
  S.ust[u] = state;
  build(S, u);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const S = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let pkg = Math.floor(kv[0] + 0.5);
  pkg = pkg < 0 ? 0 : pkg > 4 ? 4 : pkg;
  let lq = Math.floor(kv[1] * 64 + 0.5);
  lq = lq < 0 ? 0 : lq > 256 ? 256 : lq;
  let pq = Math.floor(kv[2] * 256 + 0.5);
  pq = pq < -256 ? -256 : pq > 256 ? 256 : pq;
  let sq = Math.floor(kv[3] * 1024 + 0.5);
  sq = sq < 0 ? 0 : sq > 1024 ? 1024 : sq;
  S.sq = sq;
  const pitch = pq < 0 ? 64 - ((pq * 32) >> 8) : 64 - ((pq * 16) >> 8);
  if (pkg !== S.pkg || pitch !== S.pitch || lq !== S.lq) {
    if (lq !== S.lq) buildProf(S, lq);
    S.lq = lq;
    if (pkg !== S.pkg) buildPal(S, pkg);
    S.pkg = pkg;
    S.pitch = pitch;
    for (let u = 0; u < 4; u++) if (S.made[u]) build(S, u);
    const h = (S.b0 + 1) & 3;
    if (S.done > S.n[h]) S.done = S.n[h];
  }
  if (!S.init) {
    S.init = 1;
    newUnit(S, 0, 3);
    newUnit(S, 1, 1);
    newUnit(S, 2, 0);
    S.done = S.n[1];
    S.phase = 2;
    S.pt = 0;
  }
  const us = Math.round(dt * 1e6);
  S.c1 = (S.c1 + Math.imul(us, 197)) >>> 0;
  S.c2 = (S.c2 + Math.imul(us, 163)) >>> 0;
  S.c3 = (S.c3 + Math.imul(us, 139)) >>> 0;
  S.c4 = (S.c4 + Math.imul(us, 149)) >>> 0;
  S.c5 = (S.c5 + Math.imul(us, 39)) >>> 0;
  S.c6 = (S.c6 + Math.imul(us, 1433)) >>> 0;
  S.c7 = (S.c7 + Math.imul(us, 51)) >>> 0;
  S.c8 = (S.c8 + Math.imul(us, 33)) >>> 0;
  for (let i = 0; i < 8; i++) if (S.spl[i] > 0) S.spl[i] -= us;

  const h = (S.b0 + 1) & 3, hb = h * MAXW;
  if (S.phase === 0) {
    S.pt += us;
    if (S.pt >= IDX_US) {
      S.b0 = (S.b0 + 1) & 3;
      S.ust[(S.b0 + 1) & 3] = 1;
      S.done = 0;
      S.bp = 0;
      S.phase = 1;
      S.off = OFF0;
    } else {
      let s = ((S.pt * 256) / IDX_US) | 0;
      s = (s * s * (768 - 2 * s)) >> 16;
      S.off = OFF0 + ((s * 64) >> 8);
    }
  } else if (S.phase === 1) {
    S.bp += us;
    while (S.bp >= WIRE && S.done < S.n[h]) {
      S.bp -= WIRE;
      S.done++;
    }
    if (S.done >= S.n[h]) {
      S.phase = 2;
      S.pt = 0;
    }
  } else if (S.phase === 2) {
    S.pt += us;
    if (S.pt >= PAUSE) {
      S.phase = 3;
      S.F = 0;
      S.Facc = 0;
      S.ust[h] = 2;
      for (let k = 0; k < S.n[h]; k++) S.wfl[hb + k] &= 3;
    }
  } else if (S.phase === 3) {
    S.Facc += us * (320 + ((400 * S.sq) >> 10));
    S.F = Math.floor(S.Facc / 1048576);
    const wa = 16 + ((80 * S.sq) >> 10), sh = (S.c6 >>> 26) + S.wph[h];
    const n = S.n[h];
    for (let k = 0; k < n; k++) {
      const w = hb + k;
      const fr = S.F + ((WAVE[((S.wvm[w] >> 2) + sh) & 63] * wa) >> 8);
      const e = fr > S.wum[w] ? (fr - S.wum[w]) * 3 : 0;
      S.we[w] = e > 256 ? 256 : e;
    }
    // neighbours pushed into each other touch with a spark
    const A = (isqrt(S.sq << 10) * 6) >> 5;
    for (let k = 0; k + 1 < n; k++) {
      const w = hb + k;
      if ((S.wfl[w] & 6) !== 2) continue;
      const e0 = S.we[w], e1 = S.we[w + 1];
      if ((e0 === 0 && e1 === 0) || (e0 === 256 && e1 === 256)) continue;
      const a0 = (S.wam[w] * A) >> 8, a1 = (S.wam[w + 1] * A) >> 8;
      const x0 = ((S.wax[w] + S.wbx[w]) >> 1) + ((((S.wnx[w] * a0) >> 8) * e0) >> 8);
      const y0 = ((S.way[w] + S.wby[w]) >> 1) + ((((S.wny[w] * a0) >> 8) * e0) >> 8);
      const x1 = ((S.wax[w + 1] + S.wbx[w + 1]) >> 1) + ((((S.wnx[w + 1] * a1) >> 8) * e1) >> 8);
      const y1 = ((S.way[w + 1] + S.wby[w + 1]) >> 1) + ((((S.wny[w + 1] * a1) >> 8) * e1) >> 8);
      const ddx = x0 - x1, ddy = y0 - y1;
      if (ddx * ddx + ddy * ddy < 484) {
        S.wfl[w] |= 4;
        const i = S.spn;
        S.spn = (i + 1) & 7;
        S.spx[i] = (x0 + x1) >> 1;
        S.spy[i] = (y0 + y1) >> 1;
        S.spl[i] = 300000;
      }
    }
    if (S.F >= S.uend[h]) {
      S.phase = 4;
      S.pt = 0;
      S.ust[h] = 3;
      for (let k = 0; k < n; k++) S.we[hb + k] = 256;
    }
  } else {
    S.pt += us;
    if (S.pt >= CURE) {
      S.phase = 0;
      S.pt = 0;
      newUnit(S, (S.b0 + 3) & 3, 0);
    }
  }
}

let GX = 0, GY = 0, GZ = 0;

function splat(S, x, y, sh, rad, spec, pk) {
  const ix = x >> 4, iy = y >> 4, WV = S.WV, WS = S.WS;
  for (let j = -rad; j <= rad; j++) {
    const py = iy + j;
    if (py < 0 || py >= H) continue;
    const dy = py * 16 + 8 - y, dy2 = dy * dy;
    for (let i = -rad; i <= rad; i++) {
      const px = ix + i;
      if (px < 0 || px >= W) continue;
      const dx = px * 16 + 8 - x, k = (dx * dx + dy2) >> sh;
      if (k >= 64) continue;
      const c = (COV[k] * pk) >> 8, p = py * W + px;
      if (c > WV[p]) {
        WV[p] = c;
        WS[p] = spec;
      }
    }
  }
}

function shade(S, x, y, sh, rad, pk) {
  const ix = x >> 4, iy = y >> 4, SH = S.SH;
  for (let j = -rad; j <= rad; j++) {
    const py = iy + j;
    if (py < 0 || py >= H) continue;
    const dy = py * 16 + 8 - y, dy2 = dy * dy;
    for (let i = -rad; i <= rad; i++) {
      const px = ix + i;
      if (px < 0 || px >= W) continue;
      const dx = px * 16 + 8 - x, k = (dx * dx + dy2) >> sh;
      if (k >= 64) continue;
      const c = (COV[k] * pk) >> 8, p = py * W + px;
      if (c > SH[p]) SH[p] = c;
    }
  }
}

// one wire from its ball to t (Q16), with its shadow, bend and highlights
function wire(S, w, oy, tEnd, A, Lx, Ly) {
  const ax = S.wax[w], ay = S.way[w], dx = S.wbx[w] - ax, dy = S.wby[w] - ay, L = S.wln[w];
  const h0 = (S.HL * S.whf[w]) >> 8, hl = h0 > 208 ? 208 : h0, za = S.wz[w], rib = S.wfl[w] & 1;
  const kS = ((hl * 2048) / L) | 0, ch = ((-za * 32) / L) | 0;
  const am = (S.wam[w] * A) >> 8, e = S.we[w];
  const nx = (((S.wnx[w] * am) >> 8) * e) >> 8, ny = (((S.wny[w] * am) >> 8) * e) >> 8;
  let n = (L / 10) | 0;
  n = n < 6 ? 6 : n;
  const stp = (65536 / n) | 0, P = S.PROF, SP = S.SPECT;
  for (let j = 0; j <= n; j++) {
    const t = j === n ? 65536 : j * stp;
    if (t > tEnd) break;
    const ti = t >> 10, z = (P[ti] * hl) >> 8, sw = SWB[ti];
    const px = ax + ((dx * t) >> 16) + ((nx * sw) >> 8), py = ay + ((dy * t) >> 16) + ((ny * sw) >> 8) + oy;
    let sl = ((P[ti < 64 ? ti + 1 : 64] - P[ti > 0 ? ti - 1 : 0]) * kS >> 9) + ch;
    sl = sl < 0 ? -sl : sl;
    const zs = z + ((za * (65536 - t)) >> 16);
    const ls = zs >= 128 ? 2 : zs >> 6;
    if ((ls ? j % 3 === 0 : !(j & 1)) || j === n) shade(S, px + ((zs * Lx) >> 8), py + ((zs * Ly) >> 8), 4 + ls, ls ? 2 : 1, 256 - ls * 40);
    GX = px;
    GY = py - ((z * 154) >> 8);
    GZ = z;
    // a loop high above the die is out of focus: wider and softer
    splat(S, GX, GY, rib ? 5 : 3, rib ? 2 : 1, SP[sl > 63 ? 63 : sl], 256);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const S = params.st;
  const WV = S.WV, WS = S.WS, SH = S.SH, AD = S.AD, PAL = S.PAL, SPW = S.SPW;
  WV.fill(0);
  WS.fill(0);
  SH.fill(0);
  AD.fill(0);
  // this frame's light: the ring's reflection, the angle its highlights sit at, the side lamp's shadows
  const rcx = 32 + ((SIN[S.c2 >>> 22] * 10) >> 14), rcy = 64 + ((SIN[S.c3 >>> 22] * 24) >> 14);
  // the lamp drifts warmer and cooler, brighter and dimmer
  const ct = SIN[S.c7 >>> 22], fi = 256 + ((SIN[S.c8 >>> 22] * 32) >> 14);
  const fr = ((256 + ((ct * 16) >> 14)) * fi) >> 8, fg = fi, fb = ((256 - ((ct * 18) >> 14)) * fi) >> 8;
  for (let i = 0; i < 768; i += 3) {
    const r = (S.PB[i] * fr) >> 8, g = (S.PB[i + 1] * fg) >> 8, b = (S.PB[i + 2] * fb) >> 8;
    PAL[i] = r > 255 ? 255 : r;
    PAL[i + 1] = g > 255 ? 255 : g;
    PAL[i + 2] = b > 255 ? 255 : b;
  }
  const rr = 44 + ((SIN[S.c1 >>> 22] * 10) >> 14), rr2 = rr * rr, invQ = (131072 / rr) | 0;
  const s0 = 3 + ((26 * (16384 + SIN[S.c4 >>> 22])) >> 15), wd = 4 + (s0 >> 1);
  for (let k = 0; k < 64; k++) {
    const d = k - s0, v = 255 - (((d * d * 255) / (wd * wd)) | 0);
    S.SPECT[k] = v < 40 ? 40 : v;
  }
  const ph = S.c5 >>> 22, Lx = (SIN[(ph + 256) & 1023] * 280) >> 14, Ly = (SIN[ph] * 280) >> 14;
  const A = (isqrt(S.sq << 10) * 6) >> 5;
  const h = (S.b0 + 1) & 3;

  for (let s = 0; s < 4; s++) {
    const top = s * 64 - S.off, u = (S.b0 + s) & 3;
    if (top > 127 || top < -63 || !S.made[u] || S.ust[u] === 0) continue;
    const oy = top * 16, b = u * MAXW, n = S.n[u];
    const shown = u === h && S.ust[u] === 1 ? S.done : n;
    for (let k = 0; k < shown; k++) wire(S, b + S.ord[b + k], oy, 65536, A, Lx, Ly);
    for (let k = 0; k < shown; k++) {
      const w = b + S.ord[b + k];
      splat(S, S.wax[w], S.way[w] + oy, 4, 2, 150, 256);
      const tx = S.wbx[w] - S.wax[w], ty = S.wby[w] - S.way[w], L = S.wln[w];
      const qx = ((ty * 18) / L) | 0, qy = ((-tx * 18) / L) | 0;
      splat(S, S.wbx[w] + qx, S.wby[w] + oy + qy, 3, 1, 70, 256);
      splat(S, S.wbx[w] - qx, S.wby[w] + oy - qy, 3, 1, 70, 256);
    }
    // the bond in progress and the capillary's glint
    if (u === h && S.phase === 1 && S.done < n) {
      const w = b + S.ord[b + S.done], bp = S.bp;
      let gx, gy, gr, gi;
      if (bp < TRV) {
        let x0 = S.dcx[u], y0 = S.dcy[u];
        if (S.done > 0) {
          const v = b + S.ord[b + S.done - 1];
          x0 = S.wbx[v];
          y0 = S.wby[v];
        }
        let q = ((bp * 256) / TRV) | 0;
        const bump = (q * (256 - q)) >> 6;
        q = (q * q * (768 - 2 * q)) >> 16;
        gx = x0 + (((S.wax[w] - x0) * q) >> 8);
        gy = y0 + (((S.way[w] - y0) * q) >> 8) + oy - ((bump * 48) >> 8);
        gr = 30 + ((bump * 24) >> 8);
        gi = 150;
      } else {
        splat(S, S.wax[w], S.way[w] + oy, 4, 2, 150, 256);
        if (bp < TRV + BALL) {
          gx = S.wax[w];
          gy = S.way[w] + oy;
          gr = 26;
          gi = 255;
          if (bp < TRV + 24000) {
            const ix = gx >> 4, iy = gy >> 4;
            for (let j = -1; j <= 1; j++)
              for (let i = -1; i <= 1; i++) {
                const px = ix + i, py = iy + j;
                if (px >= 0 && px < W && py >= 0 && py < H) AD[py * W + px] = i === 0 || j === 0 ? 255 : 150;
              }
          }
        } else {
          const t = bp >= TRV + BALL + LOOP ? 65536 : (((bp - TRV - BALL) * 256) / LOOP | 0) << 8;
          wire(S, w, oy, t, A, Lx, Ly);
          gx = GX;
          gy = GY;
          gr = 26 + (GZ >> 2);
          gi = 200;
          if (bp >= TRV + BALL + LOOP) {
            gx = S.wbx[w];
            gy = S.wby[w] + oy;
            gr = 26;
            gi = 255;
          }
        }
      }
      const lo = gr - 22, hi = gr + 22, den = 44 * gr, ix = gx >> 4, iy = gy >> 4, rg = (hi >> 4) + 1;
      for (let j = -rg; j <= rg; j++) {
        const py = iy + j;
        if (py < 0 || py >= H) continue;
        const dy = py * 16 + 8 - gy;
        for (let i = -rg; i <= rg; i++) {
          const px = ix + i;
          if (px < 0 || px >= W) continue;
          const dx = px * 16 + 8 - gx, e = dx * dx + dy * dy - gr * gr, ae = e < 0 ? -e : e;
          if (lo > 0 && e < 0 && dx * dx + dy * dy < lo * lo) continue;
          let v = 255 - (((ae * 255) / den) | 0);
          if (v <= 0) continue;
          v = (v * gi) >> 8;
          const p = py * W + px;
          if (v > AD[p]) AD[p] = v;
        }
      }
    }
  }
  // sparks where swept wires touch
  const ho = ((h - S.b0) & 3) * 64 - S.off;
  for (let i = 0; i < 8; i++) {
    if (S.spl[i] <= 0) continue;
    const v = (S.spl[i] * 255) / 300000 | 0, ix = S.spx[i] >> 4, iy = (S.spy[i] >> 4) + ho;
    for (let j = -2; j <= 2; j++)
      for (let k = -2; k <= 2; k++) {
        const px = ix + k, py = iy + j, d = (j < 0 ? -j : j) + (k < 0 ? -k : k);
        if (px < 0 || px >= W || py < 0 || py >= H || d > 2) continue;
        const a = d === 0 ? v : d === 1 ? (v * 3) >> 2 : v >> 2, p = py * W + px;
        if (a > AD[p]) AD[p] = a;
      }
  }

  // the frame
  const F = S.F, wa = 16 + ((80 * S.sq) >> 10), wsh = S.c6 >>> 26;
  for (let y = 0; y < H; y++) {
    const sy = y + S.off, u = (S.b0 + (sy >> 6)) & 3, ly = sy & 63, mrow = u * 4096 + ly * 64;
    const st = S.ust[u], em = st === 3 ? 1 : st === 2 ? 2 : 0;
    const bcx = S.bcx[u], bhx = S.bhx[u], rd = S.brd[u], yq = ly * 16 + 8 - S.bcy[u];
    const rowIn = em && (rd ? yq < bhx && yq > -bhx : yq < S.bhy[u] && yq > -S.bhy[u]);
    const fx = S.fx[u], fy = S.fy[u], uy = yq * fy, vy = yq * fx, uh = S.uh[u], wp = S.wph[u] + wsh;
    const rlim = bhx * bhx - yq * yq;
    const dy2 = (y - rcy) * (y - rcy) - rr2;
    for (let x = 0; x < W; x++) {
      const m = S.mat[mrow + x], p = y * W + x;
      let r = PAL[m * 3], g = PAL[m * 3 + 1], bl = PAL[m * 3 + 2];
      const dxr = x - rcx;
      let ei = (((dxr * dxr + dy2) * invQ) >> 16) + 128;
      ei = ei < 0 ? 0 : ei > 255 ? 255 : ei;
      const band = RB[ei], sv = (band * SPW[m >> 4]) >> 9;
      r += (sv * 220) >> 8;
      g += (sv * 222) >> 8;
      bl += (sv * 236) >> 8;
      const q = SH[p];
      if (q) {
        const f = 256 - ((q * 170) >> 8);
        r = (r * f) >> 8;
        g = (g * f) >> 8;
        bl = (bl * f) >> 8;
      }
      let inE = 0, rim = 0;
      if (rowIn) {
        const xq = x * 16 + 8 - bcx;
        if (rd ? xq * xq < rlim : xq < bhx && xq > -bhx) {
          if (em === 1) inE = 1;
          else {
            const uu = ((xq * fx + uy) >> 8) + uh, vv = (-xq * fy + vy) >> 8;
            const fr = F + ((WAVE[((vv >> 2) + wp) & 63] * wa) >> 8);
            if (uu < fr) {
              inE = 1;
              if (fr - uu < 24) rim = (24 - (fr - uu)) * 7;
            }
          }
        }
      }
      const wv = WV[p];
      if (inE) {
        const es = (band * 90) >> 8;
        r = 20 + ((r * 84) >> 8) + es + rim;
        g = 20 + ((g * 84) >> 8) + es + rim;
        bl = 24 + ((bl * 84) >> 8) + es + rim;
        if (wv) {
          const k = WS[p] * 3, a = (wv * 150) >> 8;
          r += (GOLD[k] * a) >> 8;
          g += (GOLD[k + 1] * a) >> 8;
          bl += (GOLD[k + 2] * a) >> 8;
        }
      } else if (wv) {
        const k = WS[p] * 3;
        r += ((GOLD[k] - r) * wv) >> 8;
        g += ((GOLD[k + 1] - g) * wv) >> 8;
        bl += ((GOLD[k + 2] - bl) * wv) >> 8;
      }
      const ad = AD[p];
      if (ad) {
        r += ad;
        g += (ad * 250) >> 8;
        bl += (ad * 236) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
