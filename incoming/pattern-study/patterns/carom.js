// ===== Patternflow pattern =====
// Title:   Carom
// Family:  mirrorrelay
// Idea:    Four white lasers in the frame fire into a dark, hazy field of small two-sided mirrors that each turn on their own, and every beam is handed from mirror to mirror wherever they happen to face, so its zigzag swings while the mirrors turn and jumps to a new route the instant one turns past it; some of the mirrors are dichroic glass that turns amber and lets cyan through, or the reverse, so white light parts into the two colours as it is handed on, and the haze shows each beam only as bright as the smoke it crosses.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 577
// Round:   577
// ===============================
// @matrix 64x128
// @knobs Notch=-1..1, Mirrors=0..4, Haze=-1..1, Split=-1..1
//
// Knob 1: Notch. How the mirrors turn. At -1 they turn freely, so every beam sweeps across the field and its route keeps bending. At the opening each mirror rests at a right angle or a diagonal for a moment and then swings on, so the beams hold still in square zigzags between swings. At 1 they click from one eighth of a turn to the next and wait there, and the field is a still lattice of right-angled light that changes one corner at a time. The lasers' aims step the same way.
// Knob 2: Mirrors. How many mirrors stand in the field: 16, 26, 38 at the opening, 52 or 68. Few mirrors send long straight beams across the panel; many catch each beam in tight zigzags.
// Knob 3: Haze. How much smoke hangs in the room. At -1 the air is almost clear: the beams are thin threads that keep their strength, and the mirrors flash hard where they are struck. At 1 the smoke is thick: each beam is a wide blade that dims as it goes, so the light is brightest near the lasers.
// Knob 4: Split. How many of the mirrors are dichroic glass. At -1 none, and the four beams stay white all the way. At the opening about one in four is glass, and a white beam that reaches one parts in two there, amber one way and cyan the other. At 1 every mirror is glass: white light lasts only to the first turn, and after it each colour is turned by half the panes and passes straight through the rest.
//
// The picture. The room is dark. Two lasers sit in the top of the frame aiming down, one low on the left aiming right and one low on the right aiming left, and each swings its aim slowly back and forth. The mirrors are short silver strokes; the glass panes are longer and faintly tinted with the colour they turn, and each one flashes in the colour of the beam it turns. The sides and the top of the room are mirrors too, so light leaves only through the foot. Where an amber beam crosses a cyan one they add toward white. Smoke drifts up through the room in slow wisps that show only where a beam crosses them, brighter there. Dust motes drift through the air and glint for a moment as they cross a beam. Every two minutes or so a plume of fog rises from a corner of the foot and lingers, and the beams inside it brighten.
//
// The device twin, carom.h, draws the same frames: every number below is an integer, the sine and the profile tables are built from integers, the clock counts 60 ticks a second and the one random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const PW = W << 8, PH = H << 8;
const TICK = 16667; // 60 ticks a second
const NMAX = 68; // mirrors at most
const NE = 4; // lasers
const NSEG = 176; // beam segments a frame at most
const NRAY = 64; // rays waiting at once at most
const DMAX = 12; // turns one beam takes at most
const IMIN = 256; // a beam fainter than this (of 4096) is dropped
const ML = 800; // half the length of a mirror, 3.125 px
const GL = 1408; // half the length of a glass pane, 5.5 px
const RM = 926, RG = 1522; // how far from its centre a mirror or a pane lights an LED
const NDUST = 40;
const COUNTS = [16, 26, 38, 52, 68];
const S17 = 1 << 17; // an eighth of a turn, in 2^20 units of a turn
const HC = 4; // a haze cell is 4 x 4 LEDs
const CW = W / HC + 1, CH = H / HC + 1; // haze corners
const WARM = 240; // ticks run before the first frame

// laser positions (Q8) and aims (4096 a turn: 0 right, 1024 down); all four are white
const EX = [3200, 13184, 64, PW - 64];
const EY = [64, 64, 28160, 24576];
const EA = [1024, 1024, 0, 2048];
// white, and the amber and the cyan a dichroic pane parts it into
const COL = [
  [255, 238, 222],
  [255, 128, 18],
  [14, 120, 255],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinA = (a) => SN[a & 4095];
const cosA = (a) => SN[(a + 1024) & 4095];

// exp(-x*x) for x = i / 32, Q16, as (1 - x*x / 16)^16
const GA = new Int32Array(160);
for (let i = 0; i < 160; i++) {
  let v = 65536 - 4 * i * i;
  if (v < 0) v = 0;
  for (let k = 0; k < 4; k++) v = Math.floor((v * v) / 65536);
  GA[i] = v;
}
const gauss = (d, sg) => { // d and sg in 1/32 px
  const i = ((d * 32) / sg) | 0;
  return i < 160 ? GA[i] : 0;
};

// the tone curve: light summed in Q8 to a panel level, soft past 1
const TONE = new Uint8Array(1025);
for (let v = 0; v <= 1024; v++) TONE[v] = Math.floor((255 * v * 1344) / (1024 * (v + 320)));

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newState() {
  const I = (n) => new Int32Array(n);
  return {
    init: 0, acc: 0, rs: 1, T: 0, n: 38, r: 134, hb: 120, hw: 90, ht: 0, st: 70, sT: -1, pH: -1,
    MX: I(NMAX), MY: I(NMAX), MF: I(NMAX), MW: I(NMAX), MS: I(NMAX), MA: I(NMAX), ML3: I(NMAX * 3),
    EP: I(NE), EW: I(NE),
    // segments of this frame
    SX0: I(NSEG), SY0: I(NSEG), SX1: I(NSEG), SY1: I(NSEG), SA: I(NSEG), SI0: I(NSEG), SI1: I(NSEG), SC: I(NSEG), SL: I(NSEG), SH: I(NSEG),
    ns: 0,
    // rays waiting
    RX: I(NRAY), RY: I(NRAY), RA: I(NRAY), RI: I(NRAY), RC: I(NRAY), RK: I(NRAY), RD: I(NRAY),
    // dust
    DX: I(NDUST), DY: I(NDUST), DVX: I(NDUST), DVY: I(NDUST), DG: I(NDUST * 4),
    // smoke: a noise of 32 x 32 and the plume
    cols: 2, rows: 1, RY0: I(NMAX), RY1: I(NMAX),
    NZ: new Uint8Array(1024), CM: I(CW * CH), HZ: new Uint8Array((W >> 1) * (H >> 1)),
    pa: -1, px: 0, py: 0, pvx: 0, pn: 0,
    PR: I(160),
    acc3: new Uint16Array(W * H * 3),
  };
}

// a 32 x 32 value noise, tiled, smoothed by integer averaging
function noise(s) {
  const raw = new Uint8Array(1024);
  for (let i = 0; i < 1024; i++) raw[i] = rnd(s) >>> 24;
  for (let pass = 0; pass < 3; pass++) {
    const src = pass === 0 ? raw : s.NZ.slice();
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let a = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += src[((y + dy) & 31) * 32 + ((x + dx) & 31)];
      s.NZ[y * 32 + x] = (a / 9) | 0;
    }
  }
  // stretch to the full range
  let lo = 255, hi = 0;
  for (let i = 0; i < 1024; i++) { if (s.NZ[i] < lo) lo = s.NZ[i]; if (s.NZ[i] > hi) hi = s.NZ[i]; }
  const sp = hi - lo < 1 ? 1 : hi - lo;
  for (let i = 0; i < 1024; i++) s.NZ[i] = (((s.NZ[i] - lo) * 255) / sp) | 0;
}

// the mirrors on a jittered lattice
function lay(s) {
  const n = s.n;
  let cols = 2;
  while ((cols + 1) * (cols + 1) * 2 <= n) cols++;
  const rows = ((n + cols - 1) / cols) | 0;
  const cw = ((PW - 1024) / cols) | 0, ch = ((PH - 1536) / rows) | 0;
  s.cols = cols;
  s.rows = rows;
  for (let r = 0; r < rows; r++) { s.RY0[r] = PH; s.RY1[r] = 0; }
  let k = 0;
  for (let r = 0; r < rows && k < n; r++) for (let c = 0; c < cols && k < n; c++) {
    const off = (r & 1) ? (cw >> 2) : -(cw >> 2);
    let x = 512 + c * cw + (cw >> 1) + off + ((rndi(s, cw >> 1) - (cw >> 2)) | 0);
    let y = 768 + r * ch + (ch >> 1) + ((rndi(s, ch >> 1) - (ch >> 2)) | 0);
    x = x < 1280 ? 1280 : x > PW - 1280 ? PW - 1280 : x; // clear of the side walls
    y = y < 768 ? 768 : y > PH - 768 ? PH - 768 : y;
    s.MX[k] = x;
    s.MY[k] = y;
    if (y < s.RY0[r]) s.RY0[r] = y;
    if (y > s.RY1[r]) s.RY1[r] = y;
    s.MF[k] = rnd(s) >>> 12;
    const w = 234 + rndi(s, 420);
    s.MW[k] = (rnd(s) >>> 31) ? w : -w;
    s.MS[k] = rnd(s) >>> 24;
    k++;
  }
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  if (s.rs === 0) s.rs = 1;
  noise(s);
  for (let e = 0; e < NE; e++) {
    s.EP[e] = rnd(s) >>> 12;
    s.EW[e] = 350 + rndi(s, 250); // a swing takes 30 to 50 seconds
  }
  for (let d = 0; d < NDUST; d++) {
    s.DX[d] = rndi(s, PW);
    s.DY[d] = rndi(s, PH);
    s.DVX[d] = rndi(s, 33) - 16;
    s.DVY[d] = -rndi(s, 24) - 4;
  }
  s.pn = 1800 + rndi(s, 3600); // the first plume in 30 to 90 seconds
  lay(s);
}

// the notched turn: free angle F in 2^20 a turn to a drawn angle in 4096 a turn
function notch(F, r) {
  const G = (F + (1 << 16)) >>> 0;
  const p = (G & (S17 - 1)) >> 9;
  let g;
  if (r >= 256) g = p;
  else if (p < 256 - r) g = 0;
  else {
    g = (((p - (256 - r)) << 8) / r) | 0;
    g = (g * g * (768 - 2 * g)) >> 16;
  }
  return ((((G >>> 17) << 9) + 2 * g - 256) & 4095);
}

function tick(s) {
  s.T++;
  // dust drifts up, wandering
  for (let d = 0; d < NDUST; d++) {
    if ((rnd(s) >>> 27) === 0) {
      s.DVX[d] += rndi(s, 9) - 4;
      s.DVY[d] += rndi(s, 7) - 3;
      s.DVX[d] = s.DVX[d] < -20 ? -20 : s.DVX[d] > 20 ? 20 : s.DVX[d];
      s.DVY[d] = s.DVY[d] < -26 ? -26 : s.DVY[d] > -2 ? -2 : s.DVY[d];
    }
    s.DX[d] += s.DVX[d];
    s.DY[d] += s.DVY[d];
    if (s.DX[d] < 0) s.DX[d] += PW;
    if (s.DX[d] >= PW) s.DX[d] -= PW;
    if (s.DY[d] < 0) { s.DY[d] += PH; s.DX[d] = rndi(s, PW); }
  }
  // the fog plume
  if (s.pa >= 0) {
    s.pa++;
    s.py -= 22;
    s.px += s.pvx;
    if (s.pa > 3000) s.pa = -1;
  } else if (--s.pn <= 0) {
    s.pa = 0;
    const left = rnd(s) >>> 31;
    s.px = left ? 2048 : PW - 2048;
    s.py = PH + 1024;
    s.pvx = left ? 6 + rndi(s, 8) : -6 - rndi(s, 8);
    s.pn = 3000 + 1800 + rndi(s, 4200); // the next one 80 to 150 seconds after this one starts
  }
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  const u = cl(kv[0], -256, 256) + 256;
  s.r = 256 - ((u * 244) >> 9);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const n = COUNTS[ni];
  const h = cl(kv[2], -256, 256) + 256; // 0..512
  s.hb = 30 + ((h * 190) >> 9);
  s.hw = 50 + ((h * 70) >> 9);
  s.ht = h;
  const sv = cl(kv[3], -256, 256) + 256;
  s.st = (sv * sv) >> 10;
  if (!s.init) {
    s.init = 1;
    s.n = n;
    first(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (n !== s.n) {
    s.n = n;
    lay(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// ---- the light ----

function trace(s) {
  const T = s.T;
  for (let m = 0; m < s.n; m++) s.MA[m] = notch((s.MF[m] + Math.imul(s.MW[m], T)) & 0xfffff, s.r);
  s.ML3.fill(0);
  let sp = 0;
  for (let e = NE - 1; e >= 0; e--) {
    const ph = ((s.EP[e] + Math.imul(s.EW[e], T)) >>> 8) & 4095;
    const sw = (sinA(ph) * 9216) >> 10; // a swing of 51 degrees each way, 2^20 a turn
    const F = ((EA[e] << 8) + sw) & 0xfffff;
    s.RX[sp] = EX[e]; s.RY[sp] = EY[e]; s.RA[sp] = notch(F, s.r);
    s.RI[sp] = 4096; s.RC[sp] = 0; s.RK[sp] = -1; s.RD[sp] = 0;
    sp++;
  }
  let ns = 0;
  const n = s.n;
  while (sp > 0 && ns < NSEG) {
    sp--;
    const x = s.RX[sp], y = s.RY[sp], a = s.RA[sp], I0 = s.RI[sp], c = s.RC[sp], sk = s.RK[sp], dp = s.RD[sp];
    const dx = cosA(a), dy = sinA(a);
    // where it meets a wall: the sides (-2) and the top (-4) are mirrors, and it leaves through the foot (-1)
    let best = 1 << 30, hit = -1;
    if (dx > 0) { const t = Math.trunc(((PW - 1 - x) * 16384) / dx); if (t < best) { best = t; hit = -2; } }
    else if (dx < 0) { const t = Math.trunc(((-x) * 16384) / dx); if (t < best) { best = t; hit = -2; } }
    if (dy > 0) { const t = Math.trunc(((PH - 1 - y) * 16384) / dy); if (t < best) { best = t; hit = -1; } }
    else if (dy < 0) { const t = Math.trunc(((-y) * 16384) / dy); if (t < best) { best = t; hit = -4; } }
    if (best < 0) best = 0;
    const cols = s.cols, rows = s.rows;
    for (let i = 0; i < rows; i++) {
      const r = dy < 0 ? rows - 1 - i : i;
      // the rows lie in order down the panel, so once one lies past the ray's reach, all after it do
      const yb = y + ((best * dy) >> 14);
      const lo = (yb < y ? yb : y) - GL, hi = (yb < y ? y : yb) + GL;
      if (dy < 0 ? s.RY1[r] < lo : s.RY0[r] > hi) break;
      if (s.RY1[r] < lo || s.RY0[r] > hi) continue;
      for (let j = 0; j < cols; j++) {
        const m = r * cols + j;
        if (m >= n) break;
        if (m === sk) continue;
        const wx = s.MX[m] - x, wy = s.MY[m] - y;
        const along = wx * dx + wy * dy; // Q22
        if (along < -GL * 16384 || along > (best + GL) * 16384) continue;
        const nu = wx * dy - wy * dx; // the centre's distance from the line, Q22
        if (nu > GL * 16384 || nu < -GL * 16384) continue;
        const ux = cosA(s.MA[m]), uy = sinA(s.MA[m]);
        const den = dx * uy - dy * ux; // Q28
        if (den > -1048576 && den < 1048576) continue;
        const nt = wx * uy - wy * ux; // Q22
        const t = Math.trunc((nt * 4) / (den >> 12));
        if (t <= 8 || t >= best) continue;
        const an = nu < 0 ? -nu : nu, ad = den < 0 ? -den : den;
        if (an * 16384 > (s.MS[m] < s.st ? GL : ML) * ad) continue;
        best = t;
        hit = m;
      }
    }
    const ex = x + ((best * dx) >> 14), ey = y + ((best * dy) >> 14);
    let I1 = I0;
    {
      // the haze takes its share along the way: 1 - k t, per pixel k from the haze
      const lose = (s.ht * best) >> 13; // up to about a half over the panel at the thickest
      I1 = I0 - ((I0 * (lose > 3584 ? 3584 : lose)) >> 12);
    }
    s.SX0[ns] = x; s.SY0[ns] = y; s.SX1[ns] = ex; s.SY1[ns] = ey; s.SA[ns] = a;
    s.SI0[ns] = I0; s.SI1[ns] = I1; s.SC[ns] = c; s.SL[ns] = best; s.SH[ns] = hit;
    ns++;
    if (hit === -1 || dp >= DMAX) continue;
    if (hit < -1) {
      // the walls are long mirrors and keep four fifths
      const Ir = (I1 * 204) >> 8;
      if (Ir >= IMIN && sp < NRAY) {
        s.RX[sp] = ex; s.RY[sp] = ey; s.RA[sp] = (hit === -2 ? 2048 - a : -a) & 4095; s.RI[sp] = Ir; s.RC[sp] = c; s.RK[sp] = -1; s.RD[sp] = dp + 1;
        sp++;
      }
      continue;
    }
    const q = hit * 3;
    s.ML3[q] += (I1 * COL[c][0]) >> 8;
    s.ML3[q + 1] += (I1 * COL[c][1]) >> 8;
    s.ML3[q + 2] += (I1 * COL[c][2]) >> 8;
    const ra = (2 * s.MA[hit] - a) & 4095;
    if (s.MS[hit] < s.st) {
      // a dichroic pane turns amber (its lowest bit 0) or cyan and lets the other through,
      // so white parts into the two there
      const turns = 1 + (s.MS[hit] & 1), passes = 3 - turns;
      if (c === passes) s.SH[ns - 1] = -3;
      const Ir = (I1 * 236) >> 8, It = (I1 * 240) >> 8;
      if (c !== passes && Ir >= IMIN && sp < NRAY) {
        s.RX[sp] = ex; s.RY[sp] = ey; s.RA[sp] = ra; s.RI[sp] = Ir; s.RC[sp] = turns; s.RK[sp] = hit; s.RD[sp] = dp + 1;
        sp++;
      }
      if (c !== turns && It >= IMIN && sp < NRAY) {
        s.RX[sp] = ex; s.RY[sp] = ey; s.RA[sp] = a; s.RI[sp] = It; s.RC[sp] = passes; s.RK[sp] = hit; s.RD[sp] = dp + 1;
        sp++;
      }
    } else {
      const Ir = (I1 * 236) >> 8;
      if (Ir >= IMIN && sp < NRAY) {
        s.RX[sp] = ex; s.RY[sp] = ey; s.RA[sp] = ra; s.RI[sp] = Ir; s.RC[sp] = c; s.RK[sp] = hit; s.RD[sp] = dp + 1;
        sp++;
      }
    }
  }
  s.ns = ns;
}

// the smoke: wisps of the noise drifting up and the plume, on 4 x 4 cells, then spread to a value for each 2 x 2 LEDs
function smoke(s) {
  const T = s.T;
  const o1y = (T * 3) >> 3, o1x = (T * 1) >> 4; // in 1/256 of a noise texel
  const o2y = (T * 5) >> 4, o2x = -((T * 3) >> 5);
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    // layer one: a texel a cell; layer two: a texel two cells
    const sample = (fx, fy) => {
      const ix = fx >> 8, iy = fy >> 8, ax = fx & 255, ay = fy & 255;
      const a = s.NZ[(iy & 31) * 32 + (ix & 31)], b = s.NZ[(iy & 31) * 32 + ((ix + 1) & 31)];
      const c = s.NZ[((iy + 1) & 31) * 32 + (ix & 31)], d = s.NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
      const top = a + (((b - a) * ax) >> 8), bot = c + (((d - c) * ax) >> 8);
      return top + (((bot - top) * ay) >> 8);
    };
    const l1 = sample((cx << 8) + o1x, (cy << 8) + o1y);
    const l2 = sample((cx << 7) + o2x + 4096, (cy << 7) + o2y + 4096);
    let v = s.hb + (((l1 + l2 - 255) * s.hw) >> 8);
    if (s.pa >= 0) {
      const ag = s.pa;
      const amp = ag < 240 ? (ag * 255) / 240 | 0 : ag > 1800 ? ((3000 - ag) * 255) / 1200 | 0 : 255;
      const rad = 3072 + ag * 3; // Q8 px
      const ddx = (cx * HC << 8) - s.px, ddy = (cy * HC << 8) - s.py;
      const q = (((ddx >> 4) * (ddx >> 4) + (ddy >> 4) * (ddy >> 4)) * 64) / (((rad >> 4) * (rad >> 4)) || 1) | 0;
      if (q < 64) {
        const f = (64 - q) * (64 - q); // 0..4096
        v += (((amp * f) >> 12) * (96 + (l1 >> 1))) >> 8;
      }
    }
    s.CM[cy * CW + cx] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  for (let cy = 0; cy < CH - 1; cy++) for (let cx = 0; cx < CW - 1; cx++) {
    const a = s.CM[cy * CW + cx], b = s.CM[cy * CW + cx + 1], c = s.CM[(cy + 1) * CW + cx], d = s.CM[(cy + 1) * CW + cx + 1];
    // two by two LEDs a value: the smoke is smooth enough
    for (let j = 0; j < 2; j++) {
      const l = a + (((c - a) * (2 * j + 1)) >> 2), r = b + (((d - b) * (2 * j + 1)) >> 2);
      const row = (cy * 2 + j) * (W >> 1) + cx * 2;
      for (let i = 0; i < 2; i++) s.HZ[row + i] = l + (((r - l) * (2 * i + 1)) >> 2);
    }
  }
}

// the beam's profile across it, 1/32 px, for this haze
function profile(s) {
  const h = s.ht; // 0..512
  const core = 17, hsg = 20 + ((h * h * 64) >> 18); // core and halo widths, 1/32 px
  const hamp = 16 + ((h * 144) >> 9); // halo, of 256
  for (let i = 0; i < 160; i++) {
    s.PR[i] = ((gauss(i, core) * 200) >> 16) + ((gauss(i, hsg) * hamp) >> 16);
  }
}

function beam(s, acc, k) {
  const x0 = s.SX0[k], y0 = s.SY0[k], x1 = s.SX1[k], y1 = s.SY1[k], a = s.SA[k];
  const I0 = s.SI0[k], I1 = s.SI1[k], cc = COL[s.SC[k]];
  const ca = cosA(a), sa = sinA(a);
  const ax = ca < 0 ? -ca : ca, ay = sa < 0 ? -sa : sa;
  const HZ = s.HZ, PR = s.PR;
  const hmin = 40 + ((512 - s.ht) >> 3);
  // how far across the beam still adds eight or more: the profile falls, so halve
  let lo = 0, hi = 159;
  if (PR[0] * I0 < 32768) return;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (PR[mid] * I0 >= 32768) lo = mid;
    else hi = mid - 1;
  }
  const reach = (lo + 1) << 3; // Q8
  if (ax >= ay) {
    if (ax === 0) return;
    const xa = x0 < x1 ? x0 : x1, xb = x0 < x1 ? x1 : x0;
    const pa = (xa + 127) >> 8, pb = (xb - 128) >> 8;
    const span = x1 - x0;
    const slope = Math.trunc((sa * 16384) / ca);
    const dI = span === 0 ? 0 : Math.trunc(((I1 - I0) * 4096) / span);
    const rm = Math.trunc((reach * 16384) / ax); // no LED farther across than this is lit
    for (let px = pa < 0 ? 0 : pa; px <= pb && px < W; px++) {
      const xc = (px << 8) + 128;
      const yc = y0 + (((xc - x0) * slope) >> 14);
      const I = I0 + (((xc - x0) * dI) >> 12);
      let qa = (yc - rm + 127) >> 8, qb = (yc + rm - 128) >> 8;
      if (qa < 0) qa = 0;
      if (qb > H - 1) qb = H - 1;
      for (let py = qa; py <= qb; py++) {
        let d = (py << 8) + 128 - yc;
        if (d < 0) d = -d;
        d = (d * ax) >> 14;
        if (d >= reach) continue;
        const w = PR[d >> 3];
        const p = py * W + px;
        const v = (((w * I) >> 12) * (hmin + HZ[(py >> 1) * (W >> 1) + (px >> 1)])) >> 8;
        const o = p * 3;
        acc[o] += (v * cc[0]) >> 8;
        acc[o + 1] += (v * cc[1]) >> 8;
        acc[o + 2] += (v * cc[2]) >> 8;
      }
    }
  } else {
    const ya = y0 < y1 ? y0 : y1, yb = y0 < y1 ? y1 : y0;
    const pa = (ya + 127) >> 8, pb = (yb - 128) >> 8;
    const span = y1 - y0;
    const slope = Math.trunc((ca * 16384) / sa);
    const dI = span === 0 ? 0 : Math.trunc(((I1 - I0) * 4096) / span);
    const rm = Math.trunc((reach * 16384) / ay);
    for (let py = pa < 0 ? 0 : pa; py <= pb && py < H; py++) {
      const yc = (py << 8) + 128;
      const xc = x0 + (((yc - y0) * slope) >> 14);
      const I = I0 + (((yc - y0) * dI) >> 12);
      let qa = (xc - rm + 127) >> 8, qb = (xc + rm - 128) >> 8;
      if (qa < 0) qa = 0;
      if (qb > W - 1) qb = W - 1;
      for (let px = qa; px <= qb; px++) {
        let d = (px << 8) + 128 - xc;
        if (d < 0) d = -d;
        d = (d * ay) >> 14;
        if (d >= reach) continue;
        const w = PR[d >> 3];
        const p = py * W + px;
        const v = (((w * I) >> 12) * (hmin + HZ[(py >> 1) * (W >> 1) + (px >> 1)])) >> 8;
        const o = p * 3;
        acc[o] += (v * cc[0]) >> 8;
        acc[o + 1] += (v * cc[1]) >> 8;
        acc[o + 2] += (v * cc[2]) >> 8;
      }
    }
  }
}

// a small star of light, v of 256
const STX = [0, -1, 1, 0, 0, -1, 1, -1, 1, -2, 2, 0, 0];
const STY = [0, 0, 0, -1, 1, -1, -1, 1, 1, 0, 0, -2, 2];
const STF = [256, 120, 120, 120, 120, 44, 44, 44, 44, 30, 30, 30, 30];
function star(acc, x, y, r, g, b, v) {
  const px = x >> 8, py = y >> 8;
  for (let k = 0; k < 13; k++) {
    const X = px + STX[k], Y = py + STY[k];
    if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const q = (STF[k] * v) >> 8;
    const o = (Y * W + X) * 3;
    acc[o] += (r * q) >> 8;
    acc[o + 1] += (g * q) >> 8;
    acc[o + 2] += (b * q) >> 8;
  }
}

// a mirror: a short stroke, two LEDs wide at most
function mirror(s, acc, m) {
  const a = s.MA[m];
  const ux = cosA(a), uy = sinA(a);
  const cx = s.MX[m], cy = s.MY[m];
  const lx = s.ML3[m * 3], lg = s.ML3[m * 3 + 1], lb = s.ML3[m * 3 + 2];
  // silver, or glass tinted by the pair it turns
  const kind = s.MS[m] < s.st ? 1 + (s.MS[m] & 1) : 0;
  const ml = kind ? GL : ML, rl = kind ? RG : RM;
  const br = kind === 0 ? 40 : kind === 1 ? 66 : 12;
  const bgc = kind === 0 ? 42 : kind === 1 ? 36 : 48;
  const bb = kind === 0 ? 50 : kind === 1 ? 12 : 68;
  // walk the stroke's long axis and look a little to each side of it
  const xm = (ux < 0 ? -ux : ux) >= (uy < 0 ? -uy : uy);
  const slope = xm ? Math.trunc((uy * 16384) / ux) : Math.trunc((ux * 16384) / uy);
  const c0 = xm ? cx : cy, c1 = xm ? cy : cx, lim = xm ? W : H, lim1 = xm ? H : W;
  for (let A = (c0 - rl - 128) >> 8, Ab = (c0 + rl - 128) >> 8; A <= Ab; A++) {
    if (A < 0 || A >= lim) continue;
    const bc = c1 + (((((A << 8) + 128) - c0) * slope) >> 14);
    for (let B = (bc - 200) >> 8, Bb = (bc + 200) >> 8; B <= Bb; B++) {
      if (B < 0 || B >= lim1) continue;
      const X = xm ? A : B, Y = xm ? B : A;
      const wx = (X << 8) + 128 - cx, wy = (Y << 8) + 128 - cy;
      let ac = (wx * uy - wy * ux) >> 14;
      if (ac < 0) ac = -ac;
      if (ac > 224) continue;
      let al = (wx * ux + wy * uy) >> 14;
      if (al < 0) al = -al;
      if (al > ml + 96) continue;
      let f = 256 - ac; // across
      if (al > ml) f = (f * (ml + 96 - al)) / 96 | 0;
      if (f <= 0) continue;
      const o = (Y * W + X) * 3;
      acc[o] += (f * (br + (lx >> 3))) >> 8;
      acc[o + 1] += (f * (bgc + (lg >> 3))) >> 8;
      acc[o + 2] += (f * (bb + (lb >> 3))) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  trace(s);
  // the smoke drifts a seven-hundredth of a noise cell a tick and the plume a twelfth of an LED: once every four ticks is plenty
  if ((s.T >> 2) !== s.sT) { s.sT = s.T >> 2; smoke(s); }
  if (s.ht !== s.pH) { s.pH = s.ht; profile(s); }
  const acc = s.acc3;
  acc.fill(0);
  for (let m = 0; m < s.n; m++) mirror(s, acc, m);
  for (let k = 0; k < s.ns; k++) beam(s, acc, k);
  // flashes where beams turn
  const gl = 90 + ((512 - s.ht) >> 2);
  for (let k = 0; k < s.ns; k++) {
    if (s.SH[k] === -1) continue;
    const c = COL[s.SC[k]];
    const v = s.SH[k] === -3 ? (s.SI1[k] * gl) >> 14 : (s.SI1[k] * gl) >> 12;
    star(acc, s.SX1[k], s.SY1[k], (c[0] + 255) >> 1, (c[1] + 255) >> 1, (c[2] + 255) >> 1, v);
  }
  // dust glints where it crosses a beam: the light already summed where it is
  const sc = 110 + ((512 - s.ht) >> 2);
  const DG = s.DG;
  for (let d = 0; d < NDUST; d++) {
    const X = s.DX[d] >> 8, Y = s.DY[d] >> 8;
    const o = (Y * W + X) * 3;
    const er = acc[o], eg = acc[o + 1], eb = acc[o + 2];
    const m = er > eg ? (er > eb ? er : eb) : eg > eb ? eg : eb;
    DG[d * 4 + 3] = 0;
    if (m < 64) continue;
    DG[d * 4] = ((er * 255) / m) | 0;
    DG[d * 4 + 1] = ((eg * 255) / m) | 0;
    DG[d * 4 + 2] = ((eb * 255) / m) | 0;
    DG[d * 4 + 3] = (sc * (m > 192 ? 128 : m - 64)) >> 7;
  }
  for (let d = 0; d < NDUST; d++) {
    if (DG[d * 4 + 3] === 0) continue;
    star(acc, s.DX[d], s.DY[d], DG[d * 4], DG[d * 4 + 1], DG[d * 4 + 2], DG[d * 4 + 3]);
  }
  // the lasers in the frame
  for (let e = 0; e < NE; e++) {
    const c = COL[0];
    const px = EX[e] >> 8, py = EY[e] >> 8;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = px + i, Y = py + j;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const o = (Y * W + X) * 3;
      const f = i === 0 && j === 0 ? 256 : 70;
      acc[o] += (c[0] * f) >> 8;
      acc[o + 1] += (c[1] * f) >> 8;
      acc[o + 2] += (c[2] * f) >> 8;
    }
  }
  // the dark of the room: the smoke shows only where a beam lights it
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = acc[o] + 2, g = acc[o + 1] + 2, b = acc[o + 2] + 4;
    display.setPixel(x, y, TONE[r > 1024 ? 1024 : r], TONE[g > 1024 ? 1024 : g], TONE[b > 1024 ? 1024 : b]);
  }
}
