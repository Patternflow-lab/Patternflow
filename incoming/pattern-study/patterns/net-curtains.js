// ===== Patternflow pattern =====
// Title:   Net Curtains
// Family:  netmoire
// Idea:    Two sheer net curtains hang one behind the other against a bright window, and because their meshes are nearly the same, the faint slide of one net over the other as the air stirs them is magnified into broad bands of light that sweep, wheel and crowd across the window many times faster and farther than the cloth itself moves.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 550; the moire of two nearly equal meshes, whose fringes move by the slip between the meshes times the pitch over the pitch difference
// Round:   550
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Folds=0..4, Drape=-1..1, Skew=-1..1
//
// Knob 1: Weave. What the two nets are woven as. At -1 voile with only its upright threads showing, so the light lies in long leaning bands like the grain of wood; at the opening, 0, a square net, and the bands cross into a lattice of bright lines; at 1 a hexagonal tulle, and the lattice closes into triangles and stars.
// Knob 2: Folds. How full the front curtain is gathered: flat, three, five at the opening, seven, nine folds across the window. Every fold squeezes the cloth sideways, so the bands bend into zigzags down each fold and the folds show as soft upright shadows.
// Knob 3: Drape. The cloth. At -1 a stiff organza that swings in long slow domes, so the bands glide; at the opening a plain net; at 1 a soft chiffon that ripples in short quick waves, so the bands shiver and break up near the hem.
// Knob 4: Skew. How crooked the front curtain hangs on its rod. A few degrees either way, and the lattice turns and tightens; at the opening it hangs nearly true and the cells are as big as a hand.
//
// The picture. A tall window is seen from inside the room, filled with light. A rod crosses the top and both curtains hang from it in a gathered heading. Behind them the window's transom and mullion show as soft dark bars. The back net hangs straight to the bottom; the front net stops at a doubled hem a little above it, so a strip of plain lit net shows below the hem. Where the two nets overlap, their threads line up in some places and fill each other's holes in others, and that beat is all the picture shows: bright lines where the threads line up, dusk where they do not.
//
// The slip. The front net is 2.4 percent coarser than the back one and hangs a degree off true, so even still they beat into a lattice of cells about 27 LEDs across. The fringes stand where the slip between the nets is a whole number of threads, and a thread is 0.64 of an LED, so moving one net a third of an LED against the other carries the bands half a cell. The front net billows in three travelling waves whose swing grows from nothing at the heading to the full at the hem, so the bands at the top crawl and the bands at the bottom race. The back net creeps a little on its own slow swing. Now and then a gust fills the front net and bellies it toward the room; the cloth in the belly is seen larger, so the bands there tighten into rings round it, and the hem lifts.
//
// Time. The waves run at 0.13, 0.21 and 0.37 Hz (Drape scales them), the back net sways at 0.05 Hz and creeps on 103-, 164- and 233-second swings, gusts come every 4 to 14 seconds and one in five is a big one, the light behind swells on 41- and 67-second swings, a brighter patch of sun wanders on 151- and 233-second paths, and the light warms and cools over 410 seconds. The first update runs ten seconds so the curtains open moving.
//
// The device twin, net-curtains.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128;
const TICK = 33333; // the loops run 30 times a second
const WARM = 300; // ticks run before the first frame
// the slip is worked out on a grid of nodes four LEDs apart and read between them
const GW = 17, GH = 33, GN = GW * GH;
const KB = 6400; // threads per LED in the back net, Q12: a 0.64 LED pitch
const MU = 1573; // the front net is this much coarser, Q16: 2.4 percent
const TWID = 307; // a thread's width, 1024ths of the pitch
const FLOOR = 64; // the light left where the threads fill each other's holes, Q8
const FB = 176; // one thread family alone: the light where its threads miss, Q8
const ROD = 2, HEAD = 7, HEM0 = 121, HEMW = 640; // the rod's last row, the heading's last row, the hem row, the hem's depth in Q8 rows
const NF = [0, 3, 5, 7, 9];
const GA = 240, GS = 84; // a fold's sideways push in Q8 LEDs times the count, and how much darker a fold's flank is, Q8
// the front net's three waves: wavelength across and down in LEDs, frequency in mHz, swing across and down in Q8 LEDs
const WLX = [150, 70, 41], WLY = [240, -180, 95], WMHZ = [130, 210, 370];
const WAX = [410, 230, 115], WAY = [128, 90, 51];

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
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// smoothstep in Q8
const SM = new Int32Array(256);
for (let i = 0; i < 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// one family of threads in both nets: the light they let through by the slip between them, in 1024ths of a thread, Q8
const AT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const d = i < 512 ? i : 1024 - i;
  AT[i] = d < TWID ? SM[255 - idiv(d * 255, TWID)] : 0;
}
// a bell, 256 at 0, falling by e every 128 steps
const GAUSS = new Int32Array(1024);
{
  let v = 256 * 65536;
  for (let i = 0; i < 1024; i++) { GAUSS[i] = v >> 16; v = Math.floor((v * 65026) / 65536); }
}
// how far the cloth along a fold is pushed sideways, Q8 of the fold's swing, and how much of it the eye looks through, Q8
const FOLD = new Int32Array(256), FSH = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  FOLD[i] = (SIN[(i * 4) & 1023] + (SIN[(i * 8) & 1023] >> 2)) >> 6;
  FSH[i] = (SIN[(i * 4 + 256) & 1023] + 16384) >> 7;
}
// how much of the front net's swing reaches each row, nothing at the heading and all of it at the hem, Q8
const HANG = new Int32Array(H + 4);
for (let y = 0; y < H + 4; y++) {
  const t = clamp(idiv((y - HEAD) * 256, HEM0 - HEAD), 0, 300);
  HANG[y] = ((t * t) >> 8) * 154 + t * 102 >> 8;
}
// the window behind: Q8 of the light, with the transom, the mullion and the frame's sides softened by the nets
const BAR = new Int32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const fx = x * 16 + 8, fy = y * 16 + 8; // Q4
  const shade = (d, half, depth) => { const e = Math.abs(d) - half; return e <= 0 ? depth : e >= 24 ? 0 : (depth * SM[255 - ((e * 255) / 24 | 0)]) >> 8; };
  let s = shade(fy - 45 * 16, 20, 120);
  if (fy > 45 * 16) s = Math.max(s, shade(fx - 32 * 16, 16, 110));
  s = Math.max(s, shade(fx - 4, 12, 90), shade(fx - 1020, 12, 90));
  BAR[y * W + x] = 256 - s;
}
// the light's colour from dusk to full, for a warm afternoon and a pale overcast
const PW = new Int32Array(256 * 3), PC = new Int32Array(256 * 3);
{
  const lerp = (a, b, t) => a + (((b - a) * t) >> 8);
  for (let i = 0; i < 256; i++) {
    const t = (SM[i] + i) >> 1;
    const u = SM[i];
    PW[i * 3] = lerp(lerp(58, 188, t), 255, u); PW[i * 3 + 1] = lerp(lerp(50, 156, t), 240, u); PW[i * 3 + 2] = lerp(lerp(66, 146, t), 212, u);
    PC[i * 3] = lerp(lerp(44, 150, t), 228, u); PC[i * 3 + 1] = lerp(lerp(50, 166, t), 236, u); PC[i * 3 + 2] = lerp(lerp(66, 186, t), 244, u);
  }
}

function newState() {
  return {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, nf: 5, kk: -1,
    // phases, 32-bit turns
    PH: new Uint32Array(3), pb: 0, pc1: 0, pc2: 0, pc3: 0, ps1: 0, ps2: 0, pw1: 0, pw2: 0, pt: 0,
    // the knobs worked out
    WKX: new Int32Array(3), WKY: new Int32Array(3), DPH: new Uint32Array(3), AF: 256,
    NX: new Int32Array(3), NY: new Int32Array(3), WT: new Int32Array(3), CS: 16384, SN: 0,
    // gusts: time to the next, the gust's target and level, Q8, and the belly's place and target, Q8 LEDs
    gT: 0, gTar: 0, gl: 0, bx: 32 << 8, by: 80 << 8, bxT: 32 << 8, byT: 80 << 8,
    // this frame
    D1: new Int32Array(GN), D2: new Int32Array(GN), D3: new Int32Array(GN), LG: new Int32Array(GN),
    R1: new Int32Array(GW), R2: new Int32Array(GW), R3: new Int32Array(GW), RL: new Int32Array(GW),
    E1: new Int32Array(GW), E2: new Int32Array(GW), E3: new Int32Array(GW), EL: new Int32Array(GW),
    GSX: new Int32Array(GW), GSY: new Int32Array(GH),
    HEMQ: new Int32Array(W), HG: new Int32Array(GW), SH: new Int32Array(H + 4),
    PAL: new Int32Array(256 * 3),
    // the beats with the knobs' weights, the light each product leaves, and this frame's fold tables
    AF1: new Int32Array(1024), AF2: new Int32Array(1024), AF3: new Int32Array(1024), LUT: new Int32Array(257),
    T12: new Uint8Array(4096), L12: new Uint8Array(4096),
    FT1: new Int32Array(256), FT2: new Int32Array(256), FT3: new Int32Array(256), SHD: new Int32Array(256), HD: new Int32Array(256),
  };
}

// the knobs into the cloth: the threads' directions, the waves, the turn of the front net
function knobs(s) {
  const key = ((s.k1 + 256) * 1031 + s.k3 + 256) * 1031 + s.k4 + 256;
  if (key === s.kk) return;
  s.kk = key;
  const w = s.k1;
  let a2, a3;
  s.WT[0] = 256;
  if (w <= 0) { a2 = 256; a3 = 256; s.WT[1] = 256 + w; s.WT[2] = 0; }
  else { a2 = 256 - ((w * 85) >> 8); a3 = 512 - a2; s.WT[1] = 256; s.WT[2] = w; }
  s.NX[0] = 16384; s.NY[0] = 0;
  s.NX[1] = cosq(a2); s.NY[1] = sinq(a2);
  s.NX[2] = cosq(a3); s.NY[2] = sinq(a3);
  // the darkest the families make together, and the stretch that brings it to 0
  let tmin = 256;
  for (let j = 0; j < 3; j++) tmin = (tmin * (256 - ((s.WT[j] * (256 - FB)) >> 8))) >> 8;
  const nrm = idiv(65536, 256 - tmin);
  for (let i = 0; i < 1024; i++) {
    const c = ((256 - FB) * (256 - AT[i])) >> 8;
    s.AF1[i] = 256 - c;
    s.AF2[i] = 256 - ((s.WT[1] * c) >> 8);
    s.AF3[i] = 256 - ((s.WT[2] * c) >> 8);
  }
  for (let t = 0; t <= 256; t++) s.LUT[t] = FLOOR + (((256 - FLOOR) * (((t - tmin) * nrm) >> 8)) >> 8);
  // the first two families together, 64 steps of each thread, and the light through them
  for (let i = 0; i < 64; i++) {
    for (let j = 0; j < 64; j++) {
      const t = (s.AF1[i * 16 + 8] * s.AF2[j * 16 + 8]) >> 8, k = (i << 6) | j, l = s.LUT[t];
      s.T12[k] = t > 255 ? 255 : t;
      s.L12[k] = l > 255 ? 255 : l;
    }
  }
  // Drape: longer and slower waves for a stiff cloth, shorter and quicker for a soft one
  const ls = 256 - ((s.k3 * 96) >> 8), fs = 256 + ((s.k3 * 100) >> 8);
  for (let i = 0; i < 3; i++) {
    s.WKX[i] = idiv(idiv(262144, WLX[i]) * 256, ls);
    s.WKY[i] = idiv(idiv(262144, WLY[i]) * 256, ls);
    s.DPH[i] = ((WMHZ[i] * 143165) >> 8) * fs;
  }
  s.AF = 256 + ((s.k3 * 64) >> 8);
  // Skew: the front net's turn in Q16 radians, and its cosine and sine in Q14 by their series
  const th = 900 + s.k4 * 16;
  const th2 = (th * th) >> 16;
  const s16 = th - idiv((th2 * th) >> 16, 6);
  const c16 = 65536 - (th2 >> 1) + idiv((th2 * th2) >> 16, 24);
  s.CS = c16 >> 2; s.SN = s16 >> 2;
}

function tick(s) {
  // gusts: a new one every 4 to 14 seconds, one in five a big one that bellies the cloth somewhere new
  if (--s.gT <= 0) {
    const big = rndi(5) === 0;
    s.gTar = big ? 300 + rndi(120) : 60 + rndi(150);
    s.gT = 120 + rndi(300);
    if (big || rndi(2) === 0) { s.bxT = (12 + rndi(40)) << 8; s.byT = (44 + rndi(60)) << 8; }
  }
  s.gTar = (s.gTar * 250) >> 8;
  s.gl += (s.gTar - s.gl) >> 4;
  s.bx += (s.bxT - s.bx) >> 5;
  s.by += (s.byT - s.by) >> 5;
  for (let i = 0; i < 3; i++) s.PH[i] = (s.PH[i] + s.DPH[i]) >>> 0;
  s.pb = (s.pb + 7158279) >>> 0; // 0.05 Hz
  s.pc1 = (s.pc1 + 1389957) >>> 0; // 103 s
  s.pc2 = (s.pc2 + 872961) >>> 0; // 164 s
  s.pc3 = (s.pc3 + 614445) >>> 0; // 233 s
  s.ps1 = (s.ps1 + 948116) >>> 0; // 151 s
  s.ps2 = (s.ps2 + 614445) >>> 0; // 233 s
  s.pw1 = (s.pw1 + 3491843) >>> 0; // 41 s
  s.pw2 = (s.pw2 + 2136800) >>> 0; // 67 s
  s.pt = (s.pt + 349184) >>> 0; // 410 s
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
  s.nf = NF[(s.k2 + 128) >> 8];
  knobs(s);
  if (!s.init) {
    s.init = 1;
    for (let i = 0; i < 3; i++) s.PH[i] = rnd32() >>> 0;
    s.pb = rnd32() >>> 0; s.pc1 = rnd32() >>> 0; s.pc2 = rnd32() >>> 0; s.pc3 = rnd32() >>> 0;
    s.ps1 = rnd32() >>> 0; s.ps2 = rnd32() >>> 0; s.pw1 = rnd32() >>> 0; s.pw2 = rnd32() >>> 0; s.pt = (768 << 22) >>> 0;
    s.gT = 30 + rndi(150);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// the front net's swing at an LED, Q8 LEDs across and down, before the hang
let FX = 0, FY = 0;
const AXG = new Int32Array(3), AYG = new Int32Array(3), PHI = new Int32Array(3);
// this frame's swing of each wave, with the gust in it, and where each wave stands
function waves(s) {
  const gl = s.gl;
  for (let i = 0; i < 3; i++) {
    const gain = i === 0 ? 176 + gl : i === 1 ? 200 + (gl >> 1) : 220 + (gl >> 2);
    AXG[i] = (((WAX[i] * s.AF) >> 8) * gain) >> 8;
    AYG[i] = (((WAY[i] * s.AF) >> 8) * gain) >> 8;
    PHI[i] = s.PH[i] >>> 22;
  }
}
// the sum of the waves at a place, from each wave's position there, Q8 table steps
function sum3(a0, a1, a2) {
  const b0 = ((a0 >> 8) + PHI[0]) & 1023, b1 = ((a1 >> 8) + PHI[1]) & 1023, b2 = ((a2 >> 8) + PHI[2]) & 1023;
  FX = ((SIN[b0] * AXG[0]) >> 14) + ((SIN[b1] * AXG[1]) >> 14) + ((SIN[b2] * AXG[2]) >> 14);
  FY = ((SIN[(b0 + 300) & 1023] * AYG[0]) >> 14) + ((SIN[(b1 + 300) & 1023] * AYG[1]) >> 14) + ((SIN[(b2 + 300) & 1023] * AYG[2]) >> 14);
}
function swing(s, x, y) {
  const K = s.WKX, L = s.WKY;
  sum3(x * K[0] + y * L[0], x * K[1] + y * L[1], x * K[2] + y * L[2]);
}
// the belly a gust blows into the front net, as a scale, Q16, at a place given in Q8 LEDs
let BF = 0;
function belly(s, px, py) {
  const amp = (s.gl * 2600) >> 8;
  if (amp === 0) { BF = 0; return; }
  const dx = (px - s.bx) >> 4, dy = (py - s.by) >> 4; // Q4 LEDs
  const r2 = dx * dx + dy * dy; // Q8 LEDs squared
  const gi = (r2 * 49) >> 16; // 128 steps per 26 LEDs squared
  BF = gi > 1023 ? 0 : (amp * GAUSS[gi]) >> 8;
}

// the slip between the nets on the grid, as each thread family's phase, Q16 threads, and the light behind
function grid(s) {
  const D1 = s.D1, D2 = s.D2, D3 = s.D3, LG = s.LG;
  const pbi = s.pb >>> 22;
  const creepX = (sinq(s.pc1 >>> 22) * 205 >> 14) + (sinq(s.pc2 >>> 22) * 128 >> 14);
  const creepY = sinq(s.pc3 >>> 22) * 102 >> 14;
  const sunx = (32 << 4) + ((sinq(s.ps1 >>> 22) * 288) >> 14), suny = (62 << 4) + ((sinq(s.ps2 >>> 22) * 640) >> 14); // Q4
  const swell = ((sinq(s.pw1 >>> 22) * 14) >> 14) + ((sinq(s.pw2 >>> 22) * 10) >> 14);
  const NX = s.NX, NY = s.NY;
  // the front net's turn with its larger mesh in it, Q14
  const CM = s.CS + ((s.CS * MU) >> 16), SM2 = s.SN + ((s.SN * MU) >> 16);
  // each family's normal with the thread pitch in it: Q8 LEDs of slip to Q16 threads
  const N1x = (NX[0] * KB) >> 10, N1y = (NY[0] * KB) >> 10, N2x = (NX[1] * KB) >> 10, N2y = (NY[1] * KB) >> 10;
  const N3x = (NX[2] * KB) >> 10, N3y = (NY[2] * KB) >> 10;
  const K0 = s.WKX[0] * 4, K1 = s.WKX[1] * 4, K2 = s.WKX[2] * 4;
  waves(s);
  // the sun's patch, across and down, 0..256
  const GSX = s.GSX, GSY = s.GSY;
  for (let gx = 0; gx < GW; gx++) {
    const ex = gx * 64 - sunx, sg = (((ex * ex) >> 8) * 113) >> 10;
    GSX[gx] = sg > 1023 ? 0 : GAUSS[sg];
  }
  for (let gy = 0; gy < GH; gy++) {
    const ey = gy * 64 - suny, sg = (((ey * ey) >> 8) * 113) >> 10;
    GSY[gy] = sg > 1023 ? 0 : (GAUSS[sg] * 38) >> 8;
  }
  const bx = s.bx, by = s.by;
  let g = 0;
  for (let gy = 0; gy < GH; gy++) {
    const y = gy * 4, h = HANG[y < H ? y : H - 1], hb = h >> 1;
    const hb77 = hb * 77, hb40 = hb * 40, lg0 = 214 + ((128 - y) >> 3) + swell, gsy = GSY[gy];
    const py = y << 8;
    let a0 = y * s.WKY[0], a1 = y * s.WKY[1], a2 = y * s.WKY[2];
    for (let gx = 0; gx < GW; gx++, g++, a0 += K0, a1 += K1, a2 += K2) {
      const x = gx * 4;
      const px = x << 8;
      sum3(a0, a1, a2);
      belly(s, px, py);
      const fx = ((FX + (((px - bx) * BF) >> 16)) * h) >> 8;
      const fy = ((FY + (((py - by) * BF) >> 16)) * h) >> 8;
      const ab = (((x * 1311 + y * 1092) >> 8) + pbi) & 1023;
      const qx = px - fx, qy = py - fy;
      const sx = ((qx * CM - qy * SM2) >> 14) - px + creepX + ((SIN[ab] * hb77) >> 22);
      const sy = ((qx * SM2 + qy * CM) >> 14) - py + creepY + ((SIN[(ab + 200) & 1023] * hb40) >> 22); // Q8 LEDs
      D1[g] = (N1x * sx + N1y * sy) >> 8;
      D2[g] = (N2x * sx + N2y * sy) >> 8;
      D3[g] = (N3x * sx + N3y * sy) >> 8;
      // the light: a little brighter at the top, the swell, and the sun's patch
      const l = lg0 + ((GSX[gx] * gsy) >> 8);
      LG[g] = l > 255 ? 255 : l < 0 ? 0 : l;
    }
  }
  // the hem: where the front net's swing and its belly carry it, per column, Q8 rows
  for (let gx = 0; gx < GW; gx++) {
    const x = gx * 4, px = x << 8, py = HEM0 << 8;
    swing(s, x, HEM0);
    belly(s, px, py);
    s.HG[gx] = (HEM0 << 8) + FY - ((BF * 9) >> 4);
  }
  for (let x = 0; x < W; x++) {
    const gx = x >> 2, f = x & 3;
    s.HEMQ[x] = s.HG[gx] + (((s.HG[gx + 1] - s.HG[gx]) * f) >> 2);
  }
  // how far each row's folds have swung across, Q8 LEDs: the swing at the middle of the window
  for (let gy = 0; gy < GH; gy++) {
    const y = gy * 4;
    swing(s, 32, y);
    s.SH[gy] = (FX * HANG[y < H ? y : H - 1]) >> 8;
  }
  // the palette between the warm and the pale light
  const tw = 128 + ((sinq(s.pt >>> 22) * 110) >> 14);
  const PAL = s.PAL;
  for (let i = 0; i < 768; i++) PAL[i] = PW[i] + (((PC[i] - PW[i]) * tw) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  grid(s);
  const LG = s.LG, R1 = s.R1, R2 = s.R2, R3 = s.R3, RL = s.RL, PAL = s.PAL, HEMQ = s.HEMQ;
  const T12 = s.T12, L12 = s.L12, AF3 = s.AF3, LUT = s.LUT, FT1 = s.FT1, FT2 = s.FT2, FT3 = s.FT3, SHD = s.SHD, HD = s.HD;
  const w3 = s.WT[2];
  const nf = s.nf;
  // the folds: one fold is 65536 across, and the cloth along one pushed sideways by the same steepness at every count,
  // read as each thread family's phase, Q16 threads, and as the light the eye looks through
  const dph0 = nf * 1024, ga = nf ? idiv(GA, nf) : 0, gs = nf ? GS : 0;
  {
    const FK1 = (s.NX[0] * KB) >> 12, FK2 = (s.NX[1] * KB) >> 12, FK3 = (s.NX[2] * KB) >> 12;
    for (let i = 0; i < 256; i++) {
      const fd = (FOLD[i] * ga) >> 8; // Q8 LEDs
      FT1[i] = (fd * FK1) >> 6; FT2[i] = (fd * FK2) >> 6; FT3[i] = (fd * FK3) >> 6;
      SHD[i] = 256 - ((FSH[i] * gs) >> 8);
      HD[i] = 96 + ((FSH[i] * gs) >> 8);
    }
  }
  let hemTop = HEMQ[0];
  for (let x = 1; x < W; x++) if (HEMQ[x] < hemTop) hemTop = HEMQ[x];
  // the rod
  for (let y = 0; y <= ROD; y++) {
    const v = y === 1 ? 64 : 22;
    for (let x = 0; x < W; x++) display.setPixel(x, y, v, (v * 228) >> 8, (v * 214) >> 8);
  }
  const D1 = s.D1, D2 = s.D2, D3 = s.D3, E1 = s.E1, E2 = s.E2, E3 = s.E3, EL = s.EL;
  for (let y = ROD + 1; y < H; y++) {
    const g0 = (y >> 2) * GW, g1 = g0 + GW, fy = y & 3;
    // down a cell a quarter at a time, the steps taken afresh at each grid row
    if (fy === 0 || y === ROD + 1) {
      for (let gx = 0; gx < GW; gx++) {
        const a = g0 + gx, b = g1 + gx;
        E1[gx] = (D1[b] - D1[a]) >> 2; E2[gx] = (D2[b] - D2[a]) >> 2; E3[gx] = (D3[b] - D3[a]) >> 2; EL[gx] = (LG[b] - LG[a]) >> 2;
        R1[gx] = D1[a] + E1[gx] * fy; R2[gx] = D2[a] + E2[gx] * fy; R3[gx] = D3[a] + E3[gx] * fy; RL[gx] = LG[a] + EL[gx] * fy;
      }
    } else {
      for (let gx = 0; gx < GW; gx++) { R1[gx] += E1[gx]; R2[gx] += E2[gx]; R3[gx] += E3[gx]; RL[gx] += EL[gx]; }
    }
    const sh = s.SH[y >> 2] + (((s.SH[(y >> 2) + 1] - s.SH[y >> 2]) * fy) >> 2);
    // folds fan out a little toward the hem
    const dph = (dph0 * (256 - ((HANG[y] * 40) >> 8))) >> 8;
    let ph = ((128 - 8192 - sh) * dph) >> 8;
    const yq = (y << 8) + 128;
    const head = y <= HEAD, nearHem = yq > hemTop - HEMW;
    const row = y * W;
    for (let gx = 0; gx < 16; gx++) {
      let v1 = R1[gx], v2 = R2[gx], v3 = R3[gx], vl = RL[gx];
      const s1 = (R1[gx + 1] - v1) >> 2, s2 = (R2[gx + 1] - v2) >> 2, s3 = (R3[gx + 1] - v3) >> 2, sl = (RL[gx + 1] - vl) >> 2;
      for (let k = 0; k < 4; k++) {
        const x = gx * 4 + k;
        const L = (vl * BAR[row + x]) >> 8;
        const fi = (ph >> 8) & 255;
        let lum;
        if (head) {
          lum = (L * HD[fi]) >> 8;
        } else if (nearHem && yq > HEMQ[x]) {
          lum = (L * 132) >> 8; // below the front hem only the back net, one mesh's even grey
        } else {
          const k = (((v1 - FT1[fi]) >> 4) & 4032) | (((v2 - FT2[fi]) >> 10) & 63);
          const m = w3 ? LUT[(T12[k] * AF3[((v3 - FT3[fi]) >> 6) & 1023]) >> 8] : L12[k];
          lum = (((L * m) >> 8) * SHD[fi]) >> 8;
          if (nearHem && yq > HEMQ[x] - HEMW) lum = (lum * 150) >> 8;
        }
        const q = (lum > 255 ? 255 : lum) * 3;
        display.setPixel(x, y, PAL[q], PAL[q + 1], PAL[q + 2]);
        v1 += s1; v2 += s2; v3 += s3; vl += sl; ph += dph;
      }
    }
  }
}
