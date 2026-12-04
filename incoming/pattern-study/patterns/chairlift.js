// ===== Patternflow pattern =====
// Title:   Chairlift
// Family:  chairlift
// Idea:    A detachable chairlift climbs a snowy mountain at night, its chairs riding the haul rope at full speed past the towers, letting go in each station to creep round the bullwheel bunched close together, swinging on their hangers under warm lamps, then taking the rope again and speeding away, so a squeeze of closer chairs runs up and down the line while the wind sways the rope and the chairs.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 347; the detachable grip chairlift, whose chairs let go of the rope in the station and take it again after it, from memory
// Round:   347
// ===============================
// @matrix 64x128
// @knobs Seats=2..6, Towers=1..5, Gale=0..1, Gap=0..1
//
// Knob 1: Seats. How many people a chair holds, 2 to 6 in whole steps, opening at 2. A seat is 2 LED, so a chair is 4 LED wide at 2 and 12 at 6, and 4 LED tall at every setting; a person is a dark 2 by 2 blob on a seat, three seats in four filled in the lower station and emptied again in the upper one, so the chairs on the return are bare. At 6 a teal bubble hood runs over the roof. The rope has room for fewer wide chairs than narrow ones: at the opening Gap there are 11 chairs at 2, 9 at 3, 7 at 4, 6 at 5 and 5 at 6.
// Knob 2: Towers. How many towers hold each rope, 1 to 5 in whole steps, opening at 2. The rope runs in Towers + 1 spans that sag a tenth of their length, and the tops of the towers stand off the straight line by a fixed table of up to 4 LED, so no two settings are the same line stretched. At 1 there are two long loose spans and the chairs ride a wide bow; at 5 the line is a ladder of short taut ones. A tower is a post down to the snow, a sheave block on each rope and a red beacon that blinks every 1.7 s, and every chair gets a random kick to one side as it passes one. A lap is 178 to 182 samples and about 15.2 s whatever the setting. Turning it rebuilds the loop, and each chair keeps its share of the way round.
// Knob 3: Gale. How hard the wind blows, 0 to 1, opening at 0. The wind is 11 per cent of full at 0 and all of it at 1. At 0 the rope moves less than half a LED and a chair swings 1.7 LED rms, from the kicks of the towers and the grips alone; at 1 the rope bows up to 4 LED in the middle of a span, a chair swings 3.4 LED rms and reaches the 6.5 LED stop in a gust, and snow streams off the slope in 16 wisps that start one after another between 0.05 and 0.71. The gusts run on clocks of 11.7 and 5.3 s and the rope's own sway on 7.9 and 4.7 s.
// Knob 4: Gap. How far apart the chairs are spaced, 0 to 1, opening at 0.06. At 0 the gap is the closest the conveyor holds them, a chair's width plus 2.5 LED and a tenth over; at 1 it is 3.34 times that. With Seats at 2 that is 13 chairs at 0, one every 1.1 s and 19 LED apart on the line, 11 at the opening, 6 at 0.5 and 4 at 1, one every 3.7 s and 63 LED apart. While the count catches up a chair comes on in the biggest gap, or one fades off, every half second.
//
// The loop. A table of one sample a LED, built when Towers changes: up the climbing rope through its towers, round the upper bullwheel, down the other rope, 8 LED to its side, and round the lower one. Each sample knows its place, its direction, how far the rope sways there, which span it is in, how fast a chair goes through it and what happens to a chair that reaches it (a tower's kick, letting go of the rope, taking it again, loading, unloading). The line runs at 16.9 LED a second, 2 more or less on clocks of 9.1 and 6.3 s. In a station a chair slows to 0.375 of that, 6.3 LED a second, over 9 samples, creeps along the wheel and speeds up again over 11.
//
// The chairs. A chair is a place on the loop and a pendulum. A chair that lets go of the rope takes a multiplier on its conveyor speed from the gap ahead of it set against the gap Gap asks for, 0.66 to 1.33 with a little luck added, so the chairs bunch round the wheel and spread out again on the line; none gets closer than 2 LED to the one ahead. The pendulum is a spring with a period of 1.5 s, damped over about 2 s, pushed by the wind, by the sideways acceleration of the point it hangs from and by a random kick at each tower, at the let-go and at the catch. It lifts the chair a little as it swings out, and it stops at 6.5 LED.
//
// The night. A frame baked once: a sky from near black to indigo, a moon with a halo, four ridges, the slope in blue with soft bands, two station houses with a lit row of windows. Every chair then lays a pool of lamplight on the air round it and another on the snow under it, warm on the one and blue-white on the other. Twelve stars twinkle on 3.1 s, ten glints sit on the snow, three snow guns throw plumes on 1.7 s, a glint runs along the rope at the rope's own speed and the bullwheels turn with it. No number is drawn.
//
// The device twin, chairlift.h, draws the same frames: the state is integers, the tables are built at load, the clocks count microseconds, and every random number is one 32-bit draw (one for each chair placed and one for each event a chair meets on the loop), so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The first update runs the model 40 s ahead at the knobs it opens with, so the panel opens with chairs on the line and in both stations.

const W = 64;
const H = 128;
const NCH = 24; // the most chairs on the rope
const NSM = 256; // the most samples on the loop
const TICK_US = 16666; // 60 model ticks a second
const PRE_TICKS = 2400; // forty seconds run before the first frame, at the knobs it opens with
const VLB = 72; // line speed, Q8 samples a tick
const FST = 96; // conveyor speed in the station, share of line speed, Q8
const PRE = 2, POST = 2, RD = 9, RU = 11; // station zone, in samples: stub in, stub out, slowing, speeding up
const HG = 3; // hanger, LED
const MAXS = 6 * 65536 + 32768; // furthest a chair swings, Q16 LED
const KS = 20, CS = 64, GA = 2; // restoring and damping of the swing (of 4096 a tick), gain on the pivot's acceleration
const SAGK = 26; // rope sag, share of span length, Q8
const MS = 10, MA = 12; // dense points a span, and on half a bullwheel

// the loop's end points, Q8 LED: the rope that climbs ends at the stations; the one that returns is a bullwheel's width off
const A0X = 7 * 256, A0Y = 105 * 256, A1X = 45 * 256, A1Y = 39 * 256;
const WH = 8 * 256;
const RB = WH >> 1;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};
const hash32 = (x) => {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
};

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// one soft dab of a line, 1.75 LED across at the half level: weight by the distance from the LED's centre, Q8
const KT = new Uint16Array(448);
for (let d = 0; d < 448; d++) {
  const t = (((448 - d) * 256) / 448) | 0;
  KT[d] = (t * t * (768 - 2 * t)) >> 16;
}
// the light of a lamp by squared distance in LED, 0 to 72
const KG = new Uint8Array(100);
for (let i = 0; i < 100; i++) {
  const rq = isqrt(i * 256); // 16 times the distance
  const u = clampi(((152 - rq) * 256) / 152, 0, 256) | 0;
  KG[i] = ((u * u) >> 8) > 255 ? 255 : (u * u) >> 8;
}
// colour of lamplight on air and on snow, by how much light, 0 to 255
const LA = new Uint8Array(256 * 3);
const LS = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  LA[i * 3] = (i * 244) >> 8;
  LA[i * 3 + 1] = (i * 204) >> 8;
  LA[i * 3 + 2] = (i * 150) >> 8;
  LS[i * 3] = (i * 110) >> 8;
  LS[i * 3 + 1] = (i * 140) >> 8;
  LS[i * 3 + 2] = (i * 190) >> 8;
}

// the profile of the line: how far a tower's top stands off the chord, Q8 LED, and how far along its place slides, Q8
const PROF = new Int16Array([-512, 256, -768, 0, 512, -1024, 256, -256, 0, 512, -768, 256, -512, 512, 0, -256]);
const JIT = new Int8Array([4, -6, 8, -3, 0, 7, -8, 3, -5, 6, -2, 9, -7, 2, -4, 5]);

// the mountain: where the snow begins in each column
const G = new Int16Array(W);
{
  const X = [0, 8, 14, 20, 28, 36, 44, 49, 53, 58, 63];
  const Y = [126, 125, 124, 118, 104, 90, 72, 61, 55, 54, 53];
  for (let x = 0; x < W; x++) {
    let s = 0;
    while (s < X.length - 2 && x > X[s + 1]) s++;
    G[x] = Y[s] + ((((Y[s + 1] - Y[s]) * (x - X[s])) / (X[s + 1] - X[s])) | 0);
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, acc: 0, T: 0, ns: 0, lpq: 0, lap: 0, seats: 0, w: 0, ntar: 0, galeq: 0, gapq: 0, htk: 0, tg: 0, adj: 0,
    px: new Int32Array(NSM), py: new Int32Array(NSM), txs: new Int16Array(NSM), bmp: new Uint8Array(NSM), spn: new Uint8Array(NSM),
    fsp: new Uint16Array(NSM), evt: new Uint8Array(NSM), zn: new Uint8Array(NSM),
    tvx: new Int32Array(8), tvy: new Int32Array(8), cux: 0, cuy: 0, clx: 0, cly: 0, ox: 0, oy: 0,
    n: 0, on: new Uint8Array(NCH), fade: new Uint8Array(NCH), al: new Uint8Array(NCH), ahead: new Int8Array(NCH),
    q: new Int32Array(NCH), s: new Int32Array(NCH), sv: new Int32Array(NCH), m: new Int32Array(NCH), vxp: new Int32Array(NCH),
    mask: new Uint8Array(NCH), cxs: new Int32Array(NCH), cys: new Int32Array(NCH),
    c1: 0x2545f491, c2: 0x4f1bbcdc, c3: 0x1b873593, c4: 0x6a09e667, c5: 0x3c6ef372, c6: 0x510e527f, c7: 0x1f83d9ab, c8: 0x9b05688c,
    rp: 0, rq: 0, vl: VLB, wg: 0, wx: new Int32Array(16),
    dX: new Int32Array(200), dY: new Int32Array(200), dB: new Uint8Array(200), dS: new Uint8Array(200), dZ: new Uint8Array(200), dc: new Int32Array(201),
    swa: new Int32Array(16),
    bg: new Uint8Array(W * H * 3), fb: new Uint8Array(W * H * 3), lt: new Uint8Array(W * H),
  };
}

// ---- the loop ----------------------------------------------------------------------

// The rope's path as a table of samples a LED apart: up the line, round the upper bullwheel, down the other line, round
// the lower one. Each sample has its place, its direction, how far it sways, which span it is in, how fast a chair goes
// there and what happens to a chair that reaches it.
function build(st, T) {
  st.T = T;
  const cx = A1X - A0X, cy = A1Y - A0Y;
  const Lc = isqrt(cx * cx + cy * cy);
  const dxq = ((cx * 16384) / Lc) | 0, dyq = ((cy * 16384) / Lc) | 0;
  const nxq = -dyq, nyq = dxq;
  const ox = (nxq * WH) >> 14, oy = (nyq * WH) >> 14;
  st.ox = ox;
  st.oy = oy;
  st.cux = A1X + ((nxq * RB) >> 14);
  st.cuy = A1Y + ((nyq * RB) >> 14);
  st.clx = A0X + ((nxq * RB) >> 14);
  st.cly = A0Y + ((nyq * RB) >> 14);
  const vx = new Int32Array(8), vy = new Int32Array(8);
  vx[0] = A0X; vy[0] = A0Y; vx[T + 1] = A1X; vy[T + 1] = A1Y;
  for (let k = 1; k <= T; k++) {
    const u = ((k * 256 / (T + 1)) | 0) + JIT[(T * 5 + k) & 15];
    const dev = PROF[(T * 3 + k) & 15];
    vx[k] = A0X + ((cx * u) >> 8) + ((nxq * dev) >> 14);
    vy[k] = A0Y + ((cy * u) >> 8) + ((nyq * dev) >> 14);
    st.tvx[k] = vx[k];
    st.tvy[k] = vy[k];
  }
  const dX = st.dX, dY = st.dY, dB = st.dB, dS = st.dS, dZ = st.dZ, dc = st.dc;
  let nd = 0;
  const add = (x, y, b, sp, z) => { dX[nd] = x; dY[nd] = y; dB[nd] = b; dS[nd] = sp; dZ[nd] = z; nd++; };
  for (let j = 0; j <= T; j++) {
    const x0 = vx[j], y0 = vy[j], ex = vx[j + 1] - x0, ey = vy[j + 1] - y0;
    const sag = (isqrt(ex * ex + ey * ey) * SAGK) >> 8;
    for (let m = 0; m < MS; m++) {
      const t8 = ((m * 256) / MS) | 0, par = (t8 * (256 - t8)) >> 6;
      add(x0 + ((ex * t8) >> 8), y0 + ((ey * t8) >> 8) + ((sag * par) >> 8), par > 255 ? 255 : par, j, 0);
    }
  }
  add(A1X, A1Y, 0, 0, 1);
  const nu = nd;
  for (let m = 1; m < MA; m++) {
    const idx = ((m * 512) / MA) | 0, cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const ux = (-nxq * cs + dxq * sn) >> 14, uy = (-nyq * cs + dyq * sn) >> 14;
    add(st.cux + ((RB * ux) >> 14), st.cuy + ((RB * uy) >> 14), 0, 15, 1);
  }
  const dn0 = nd;
  for (let i = nu - 1; i >= 0; i--) add(dX[i] + ox, dY[i] + oy, dB[i], i === nu - 1 ? 15 : dS[i] + 8, i === 0 ? 3 : 2);
  for (let m = 1; m < MA; m++) {
    const idx = ((m * 512) / MA) | 0, cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const ux = (nxq * cs - dxq * sn) >> 14, uy = (nyq * cs - dyq * sn) >> 14;
    add(st.clx + ((RB * ux) >> 14), st.cly + ((RB * uy) >> 14), 0, 15, 3);
  }
  dc[0] = 0;
  for (let i = 0; i < nd; i++) {
    const k = i + 1 === nd ? 0 : i + 1;
    const ex = dX[k] - dX[i], ey = dY[k] - dY[i];
    dc[i + 1] = dc[i] + isqrt(ex * ex + ey * ey);
  }
  const lp = dc[nd];
  const ns = clampi((lp + 128) >> 8, 8, NSM - 1);
  st.ns = ns;
  st.lpq = ns * 256;
  let seg = 0;
  const px = st.px, py = st.py;
  for (let j = 0; j < ns; j++) {
    const s = ((j * lp) / ns) | 0;
    while (seg < nd - 1 && dc[seg + 1] <= s) seg++;
    const k = seg + 1 === nd ? 0 : seg + 1;
    const sl = dc[seg + 1] - dc[seg], d = s - dc[seg];
    px[j] = dX[seg] + (sl ? ((d * (dX[k] - dX[seg])) / sl) | 0 : 0);
    py[j] = dY[seg] + (sl ? ((d * (dY[k] - dY[seg])) / sl) | 0 : 0);
    st.bmp[j] = dB[seg] + (sl ? ((d * (dB[k] - dB[seg])) / sl) | 0 : 0);
    st.spn[j] = dS[seg];
    st.zn[j] = dZ[seg];
    st.evt[j] = 0;
  }
  for (let j = 0; j < ns; j++) st.txs[j] = (px[j + 1 === ns ? 0 : j + 1] - px[j === 0 ? ns - 1 : j - 1]) >> 1;
  // a tower's sheave train jolts a chair on each rope
  for (let k = 1; k <= T; k++) {
    const iu = (((dc[k * MS] * ns) + (lp >> 1)) / lp) | 0;
    const id = (((dc[dn0 + (nu - 1 - k * MS)] * ns) + (lp >> 1)) / lp) | 0;
    st.evt[iu % ns] = 1;
    st.evt[id % ns] = 1;
  }
  // the two stations: where the arc starts and how long it is
  let a0u = -1, nau = 0, a0l = -1, nal = 0;
  for (let j = 0; j < ns; j++) {
    if (st.zn[j] === 1) { if (a0u < 0) a0u = j; nau++; }
    if (st.zn[j] === 3) { if (a0l < 0) a0l = j; nal++; }
  }
  for (let j = 0; j < ns; j++) st.fsp[j] = 256;
  const zone = (a0, na, ev) => {
    const start = (a0 - PRE - RD + ns * 2) % ns, Z = RD + PRE + na + POST + RU;
    for (let r = 0; r < Z; r++) {
      const j = (start + r) % ns;
      let f;
      if (r < RD) {
        const t = ((r * 256) / RD) | 0;
        f = 256 - (((256 - FST) * ((t * t * (768 - 2 * t)) >> 16)) >> 8);
      } else if (r < RD + PRE + na + POST) f = FST;
      else {
        const t = (((r - RD - PRE - na - POST) * 256) / RU) | 0;
        f = FST + (((256 - FST) * ((t * t * (768 - 2 * t)) >> 16)) >> 8);
      }
      st.fsp[j] = f;
    }
    st.evt[start] = 2;
    st.evt[(a0 + (na >> 1)) % ns] = ev;
    st.evt[(start + Z) % ns] = 3;
  };
  zone(a0u, nau, 5);
  zone(a0l, nal, 4);
  // ticks a chair takes to go once round at line speed from the table, for the headway
  let lap = 0;
  for (let j = 0; j < ns; j++) lap += (1048576 / (VLB * st.fsp[j])) | 0;
  st.lap = lap >> 4;
}

// ---- the chairs ---------------------------------------------------------------------

// how many chairs, and the headway between them, from the knobs
function plan(st) {
  const w = st.w;
  const hmin = ((((w * 256 + 640) * 256) / (VLB * FST) | 0) * 282) >> 8; // ticks: the conveyor holds them (w + 2.5) apart, plus a little
  const h = (hmin * (256 + ((st.gapq * 600) >> 8))) >> 8;
  st.htk = h;
  st.tg = h * VLB; // a spacing on the line, Q8 samples
  st.ntar = clampi((st.lap / h) | 0, 2, NCH - 2);
}

function place(st) {
  const n = st.ntar;
  st.n = n;
  for (let i = 0; i < NCH; i++) { st.on[i] = 0; st.fade[i] = 0; st.al[i] = 255; }
  for (let i = 0; i < n; i++) {
    st.on[i] = 1;
    st.ahead[i] = i + 1 === n ? 0 : i + 1;
    st.q[i] = (((i * st.lpq) / n) | 0) + ((rnd32() >>> 24) << 2);
    if (st.q[i] >= st.lpq) st.q[i] -= st.lpq;
    st.s[i] = 0;
    st.sv[i] = 0;
    st.m[i] = 256;
    st.vxp[i] = 0;
    st.mask[i] = 0;
  }
}

function seatMask(st, r) {
  let mk = 0;
  for (let k = 0; k < st.seats; k++) if (((r >>> (k * 4)) & 15) < 12) mk |= 1 << k;
  return mk;
}

function tick(st) {
  st.c1 = (st.c1 + Math.imul(TICK_US, 472)) >>> 0;
  st.c2 = (st.c2 + Math.imul(TICK_US, 682)) >>> 0;
  st.c3 = (st.c3 + Math.imul(TICK_US, 367)) >>> 0;
  st.c4 = (st.c4 + Math.imul(TICK_US, 810)) >>> 0;
  st.c5 = (st.c5 + Math.imul(TICK_US, 544)) >>> 0;
  st.c6 = (st.c6 + Math.imul(TICK_US, 914)) >>> 0;
  st.c7 = (st.c7 + Math.imul(TICK_US, 2527)) >>> 0;
  st.c8 = (st.c8 + Math.imul(TICK_US, 1385)) >>> 0;
  const VL = VLB + ((SIN[st.c1 >>> 22] * 6) >> 14) + ((SIN[st.c2 >>> 22] * 4) >> 14);
  st.vl = VL;
  st.rp = (st.rp + VL) & 0xfffff;
  st.rq = (st.rq + VL) & 0xfffff;
  const ge = 28 + ((st.galeq * 228) >> 8);
  const g3 = st.c3 >>> 22, g4 = st.c4 >>> 22;
  st.wg = (SIN[g3] * 10 + SIN[g4] * 6) >> 4;
  // the snow on the ground blows with the gust
  const wv = ((st.wg + 2000 > 0 ? st.wg + 2000 : 0) * ge) >> 14;
  for (let k = 0; k < 16; k++) st.wx[k] = (st.wx[k] + ((wv * (150 + ((hash32(k + 77) >>> 24) & 127))) >> 8)) % (88 * 256);

  const ns = st.ns, lpq = st.lpq, evt = st.evt, fsp = st.fsp, txs = st.txs;
  const gmin = (st.w + 2) * 256;
  for (let i = 0; i < NCH; i++) {
    if (!st.on[i]) continue;
    let q = st.q[i];
    const j = q >> 8, fr = q & 255, j2 = j + 1 === ns ? 0 : j + 1;
    const f0 = fsp[j], fq = f0 + (((fsp[j2] - f0) * fr) >> 8);
    const mm = 256 + (((256 - fq) * (st.m[i] - 256)) >> 8);
    let dq = (((VL * fq) >> 8) * mm) >> 8;
    const a = st.ahead[i];
    let gap = st.q[a] - q;
    if (gap <= 0) gap += lpq;
    const room = (gap - gmin) >> 2;
    if (dq > room) dq = room < 0 ? 0 : room;
    q += dq;
    if (q >= lpq) q -= lpq;
    st.q[i] = q;
    const jn = q >> 8;
    const vxp = (dq * txs[jn]) >> 8;
    const ax = vxp - st.vxp[i];
    st.vxp[i] = vxp;
    let s = st.s[i], sv = st.sv[i];
    const t = ((((SIN[(g3 + (q >> 6)) & 1023] * 10 + SIN[(g4 + (q >> 5) * 3) & 1023] * 6) >> 4) + 3000) * ge) >> 8;
    sv += ((t * 1400) >> 14) - ((s * KS) >> 12) - ((sv * CS) >> 12) - ax * GA * 256;
    if (jn !== j) {
      const e = evt[jn];
      if (e) {
        const r = rnd32();
        const sg = r & 1 ? 1 : -1;
        if (e === 1) sv += sg * (3000 + ((r >>> 1) & 2047));
        else if (e === 2) {
          let tgap = gap - st.tg;
          let mv = 256 + ((tgap * 128) / (st.tg > 0 ? st.tg : 1) | 0);
          mv += ((r >>> 8) & 63) - 32;
          st.m[i] = clampi(mv, 170, 340);
          sv += sg * (3400 + ((r >>> 1) & 1023) * 2);
        } else if (e === 3) sv += sg * (5000 + ((r >>> 1) & 2047) * 2);
        else if (e === 4) st.mask[i] = seatMask(st, r);
        else if (e === 5) st.mask[i] = 0;
      }
    }
    s += sv;
    if (s > MAXS) { s = MAXS; if (sv > 0) sv = 0; }
    else if (s < -MAXS) { s = -MAXS; if (sv < 0) sv = 0; }
    st.s[i] = s;
    st.sv[i] = sv;
    if (st.fade[i] === 1) {
      st.al[i] = st.al[i] + 8 > 255 ? 255 : st.al[i] + 8;
      if (st.al[i] === 255) st.fade[i] = 0;
    } else if (st.fade[i] === 2) {
      if (st.al[i] <= 8) {
        st.on[i] = 0;
        st.fade[i] = 0;
        for (let p = 0; p < NCH; p++) if (st.on[p] && st.ahead[p] === i) st.ahead[p] = st.ahead[i];
        st.n--;
      } else st.al[i] -= 8;
    }
  }
  // chairs come on and go off as the knobs ask, one every half second
  if (++st.adj >= 30) {
    st.adj = 0;
    let live = 0;
    for (let i = 0; i < NCH; i++) if (st.on[i] && st.fade[i] !== 2) live++;
    if (live < st.ntar && st.n < NCH) {
      let best = -1, bg = -1;
      for (let i = 0; i < NCH; i++) {
        if (!st.on[i]) continue;
        let g = st.q[st.ahead[i]] - st.q[i];
        if (g <= 0) g += lpq;
        if (g > bg) { bg = g; best = i; }
      }
      let c = 0;
      while (c < NCH && st.on[c]) c++;
      if (best >= 0 && c < NCH) {
        st.on[c] = 1;
        st.fade[c] = 1;
        st.al[c] = 0;
        st.ahead[c] = st.ahead[best];
        st.ahead[best] = c;
        st.q[c] = (st.q[best] + (bg >> 1)) % lpq;
        st.s[c] = 0; st.sv[c] = 0; st.m[c] = 256; st.vxp[c] = 0; st.mask[c] = 0;
        st.n++;
      }
    } else if (live > st.ntar && live > 2) {
      let c = -1;
      for (let i = NCH - 1; i >= 0; i--) if (st.on[i] && st.fade[i] === 0) { c = i; break; }
      if (c >= 0) st.fade[c] = 2;
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [2, 2, 0, 0.06];
  const seats = clampi(Math.floor(kv[0] + 0.5), 2, 6);
  const T = clampi(Math.floor(kv[1] + 0.5), 1, 5);
  st.galeq = clampi(Math.floor(kv[2] * 256 + 0.5), 0, 256);
  st.gapq = clampi(Math.floor(kv[3] * 256 + 0.5), 0, 256);
  st.seats = seats;
  st.w = 2 * seats;
  if (T !== st.T) {
    const old = st.ns;
    build(st, T);
    // the loop is a different length: the chairs keep their share of it
    if (st.ready && old) for (let i = 0; i < NCH; i++) if (st.on[i]) st.q[i] = ((((st.q[i] >> 4) * st.ns) / old) | 0) << 4;
  }
  plan(st);
  if (!st.ready) {
    bake(st.bg);
    place(st);
    for (let n = 0; n < PRE_TICKS; n++) tick(st);
    st.ready = true;
    return;
  }
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < 8) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// ---- the night ----------------------------------------------------------------------

// the mountain, the ridges and the sky, baked once
function bake(bg) {
  const lerp3 = (stops, y, o) => {
    let s = 0;
    while (s < stops.length - 2 && y > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1], span = b[0] - a[0], d = clampi(y - a[0], 0, span);
    for (let c = 0; c < 3; c++) o[c] = a[c + 1] + ((((b[c + 1] - a[c + 1]) * d) / span) | 0);
  };
  const SKY = [[0, 2, 2, 10], [30, 6, 6, 28], [60, 18, 12, 58], [90, 50, 22, 84], [127, 64, 24, 86]];
  const cones = (xs, ys, ss, x) => {
    let m = 999;
    for (let i = 0; i < xs.length; i++) {
      const d = x > xs[i] ? x - xs[i] : xs[i] - x;
      const y = ys[i] + ((ss[i] * d) >> 8);
      if (y < m) m = y;
    }
    return m;
  };
  const col = [0, 0, 0];
  for (let x = 0; x < W; x++) {
    const rb = cones([0, 17, 31, 47], [41, 52, 35, 45], [190, 170, 210, 170], x);
    const rf = cones([6, 24, 41, 58, 70], [44, 56, 36, 50, 52], [230, 210, 260, 220, 200], x);
    const rm = cones([0, 18, 34, 50], [86, 92, 100, 106], [300, 260, 240, 220], x);
    const rn = cones([0, 10], [112, 118], [280, 200], x);
    for (let y = 0; y < H; y++) {
      const p = (y * W + x) * 3;
      lerp3(SKY, y, col);
      let r = col[0], g = col[1], b = col[2];
      // the moon's halo and disc
      const mx = x - 13, my = y - 17, d2 = mx * mx + my * my;
      if (d2 < 484) {
        const d = isqrt(d2 * 256) >> 4; // distance in LED
        const wgt = ((22 - d) * (22 - d) * 256 / 484) | 0;
        r += (58 * wgt) >> 8; g += (68 * wgt) >> 8; b += (120 * wgt) >> 8;
        if (d2 < 11) { r = 236; g = 240; b = 255; }
        else if (d2 < 17) { r = 150; g = 160; b = 210; }
      }
      if (y >= rb) {
        const dd = y - rb;
        const lit = dd < 2 ? 34 - dd * 17 : 0;
        r = 17 + lit; g = 13 + lit; b = 48 + lit * 2;
      }
      if (y >= rf) {
        const dd = y - rf;
        const lit = dd < 2 ? 36 - dd * 18 : 0;
        r = 12 + lit; g = 10 + lit; b = 34 + lit * 2;
      }
      if (y >= rm) {
        const dd = y - rm;
        const lit = dd < 1 ? 14 : 0;
        r = 8 + lit; g = 7 + lit; b = 26 + lit * 2;
      }
      if (y >= rn) { r = 5; g = 6; b = 20; }
      if (y >= G[x]) {
        const d = y - G[x];
        const t = d > 40 ? 40 : d;
        const band = (SIN[(((y * 256 + x * 445) >> 3) & 1023)] + 16384) >> 11;
        r = 34 - ((t * 28) / 40 | 0) + (band >> 2); g = 50 - ((t * 40) / 40 | 0) + (band >> 2); b = 94 - ((t * 66) / 40 | 0) + (band >> 2);
      }
      bg[p] = r; bg[p + 1] = g; bg[p + 2] = b;
    }
  }
  // the two station houses, dark with a lit row of windows
  const house = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const p = (y * W + x) * 3;
        const roof = y === y0;
        bg[p] = roof ? 70 : 16; bg[p + 1] = roof ? 84 : 20; bg[p + 2] = roof ? 140 : 46;
      }
    for (let x = x0 + 2; x + 1 < x0 + w - 1; x += 4)
      for (let y = y0 + 3; y < y0 + 5; y++)
        for (let k = 0; k < 2; k++) {
          const p = (y * W + x + k) * 3;
          bg[p] = 70; bg[p + 1] = 176; bg[p + 2] = 186;
        }
  };
  house(2, 112, 15, 11);
  house(46, 45, 16, 10);
}

function put(fb, p, r, g, b) {
  const dr = fb[p], dg = fb[p + 1], db = fb[p + 2];
  fb[p] = dr + r - ((dr * r + 255) >> 8);
  fb[p + 1] = dg + g - ((dg * g + 255) >> 8);
  fb[p + 2] = db + b - ((db * b + 255) >> 8);
}

function rect(fb, x0, y0, w, h, r, g, b) {
  for (let y = y0; y < y0 + h; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= W) continue;
      const p = (y * W + x) * 3;
      fb[p] = r; fb[p + 1] = g; fb[p + 2] = b;
    }
  }
}

// one soft dab at (X, Y), Q8 LED
function stamp(fb, X, Y, r, g, b) {
  const ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  const d0 = 128 - fx, d1 = d0 - 256;
  const wx0 = KT[d1 < 0 ? -d1 : d1], wx1 = KT[d0 < 0 ? -d0 : d0], wx2 = KT[d0 + 256], wx3 = d0 + 512 < 448 ? KT[d0 + 512] : 0;
  const e0 = 128 - fy, e1 = e0 - 256;
  const wy = [KT[e1 < 0 ? -e1 : e1], KT[e0 < 0 ? -e0 : e0], KT[e0 + 256], e0 + 512 < 448 ? KT[e0 + 512] : 0];
  for (let j = 0; j < 4; j++) {
    const y = iy - 1 + j;
    if (y < 0 || y >= H || wy[j] === 0) continue;
    const w = wy[j];
    let p = (y * W + ix - 1) * 3;
    for (let k = 0; k < 4; k++, p += 3) {
      const x = ix - 1 + k;
      if (x < 0 || x >= W) continue;
      const ww = ((k === 0 ? wx0 : k === 1 ? wx1 : k === 2 ? wx2 : wx3) * w) >> 8;
      if (ww === 0) continue;
      put(fb, p, (r * ww) >> 8, (g * ww) >> 8, (b * ww) >> 8);
    }
  }
}

function line(fb, X0, Y0, X1, Y1, r, g, b) {
  const dx = X1 - X0, dy = Y1 - Y0;
  const a = dx < 0 ? -dx : dx, c = dy < 0 ? -dy : dy;
  const n = ((a > c ? a : c) >> 8) + 1;
  for (let i = 0; i <= n; i++) stamp(fb, X0 + ((dx * i) / n | 0), Y0 + ((dy * i) / n | 0), r, g, b);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb, lt = st.lt, ns = st.ns;
  fb.set(st.bg);
  lt.fill(0);

  // sway of each span of rope
  const ge = 28 + ((st.galeq * 228) >> 8);
  for (let k = 0; k < 16; k++) {
    const mix = (SIN[((st.c5 >>> 22) + k * 151) & 1023] * 9 + SIN[((st.c6 >>> 22) + k * 277) & 1023] * 7) >> 4;
    st.swa[k] = ((((mix * ge) >> 8) * 1024) >> 14);
  }

  // lamplight: every chair puts a pool on the air round it and on the snow under it
  const w = st.w;
  const cxs = st.cxs, cys = st.cys;
  for (let i = 0; i < NCH; i++) {
    if (!st.on[i]) continue;
    const q = st.q[i], j = q >> 8, fr = q & 255, j2 = j + 1 === ns ? 0 : j + 1;
    let X = st.px[j] + (((st.px[j2] - st.px[j]) * fr) >> 8), Y = st.py[j] + (((st.py[j2] - st.py[j]) * fr) >> 8);
    X += (st.bmp[j] * st.swa[st.spn[j]]) >> 8;
    const s8 = st.s[i] >> 8;
    const rise = ((((s8 * s8) >> 8) / 12) | 0);
    cxs[i] = X + s8;
    cys[i] = Y - rise;
  }
  for (let i = 0; i < NCH; i++) {
    if (!st.on[i]) continue;
    const cx = (cxs[i] + 128) >> 8, cy = ((cys[i] + 128) >> 8) + HG + 2;
    const amp = ((st.al[i] * (170 + w * 6)) >> 8);
    for (let dy = -9; dy <= 9; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -9; dx <= 9; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= W) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > 90) continue;
        const p = y * W + x;
        const v = lt[p] + ((KG[d2] * amp) >> 8);
        lt[p] = v > 255 ? 255 : v;
      }
    }
    // and a pool where it falls on the snow below
    for (let dx = -7; dx <= 7; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= W) continue;
      const gy = G[x], dv = gy - cy;
      if (dv <= 0 || dv >= 44) continue;
      const v = ((((KG[dx * dx] * amp) >> 8) * (44 - dv)) / 44) | 0;
      for (let r = 0; r < 3; r++) {
        if (gy + r >= H) break;
        const p = (gy + r) * W + x, u = lt[p] + ((v * (256 - r * 80)) >> 8);
        lt[p] = u > 255 ? 255 : u;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = lt[y * W + x];
      if (!v) continue;
      const p = (y * W + x) * 3;
      if (y >= G[x]) put(fb, p, LS[v * 3], LS[v * 3 + 1], LS[v * 3 + 2]);
      else put(fb, p, LA[v * 3], LA[v * 3 + 1], LA[v * 3 + 2]);
    }

  // stars
  for (let k = 0; k < 12; k++) {
    const h = hash32(k * 7 + 3);
    const sx = 2 + (h % 60), sy = 3 + ((h >>> 8) % 40);
    const mx = sx - 13, my = sy - 17;
    if (mx * mx + my * my < 90) continue;
    const v = 150 + ((SIN[(((st.c8 >>> 22) + k * 97) & 1023)] * 90) >> 14);
    stamp(fb, sx * 256 + 128, sy * 256 + 128, (v * 150) >> 8, (v * 165) >> 8, (v * 230) >> 8);
  }

  // glitter on the snow
  for (let k = 0; k < 10; k++) {
    const h = hash32(k * 13 + 9);
    const sx = 20 + (h % 44), sy = G[sx] + 6 + ((h >>> 8) % 40);
    if (sy >= H) continue;
    const v = (SIN[(((st.c8 >>> 22) * 2 + k * 131) & 1023)] + 16384) >> 7;
    const v2 = (v * v) >> 9;
    stamp(fb, sx * 256 + 128, sy * 256 + 128, (v2 * 150) >> 8, (v2 * 190) >> 8, (v2 * 255) >> 8);
  }

  // snow blown off the slope
  for (let k = 0; k < 16; k++) {
    const h = hash32(k + 5);
    const thr = 40 + (((h & 255) * 150) >> 8);
    const a = clampi((ge - thr) * 3, 0, 255);
    if (!a) continue;
    const len = 8 + ((h >>> 8) & 7), off = 4 - ((h >>> 12) & 15);
    const x0 = (st.wx[k] >> 8) - 12;
    for (let i = 0; i < len; i++) {
      const x = x0 - i;
      if (x < 0 || x >= W) continue;
      const y = G[x] - off, v = (a * (len - i)) / len | 0;
      for (let dy = 0; dy < 2; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        put(fb, (yy * W + x) * 3, (v * 160) >> 8, (v * 184) >> 8, (v * 236) >> 8);
      }
    }
  }

  // snow guns at the foot of the slope
  for (let k = 0; k < 3; k++) {
    const gx = 18 + k * 5, gy = G[gx];
    rect(fb, gx, gy - 4, 2, 4, 40, 52, 84);
    rect(fb, gx, gy - 5, 2, 1, 150, 220, 232);
    for (let n = 0; n < 9; n++) {
      const u = (((st.c7 >>> 22) + n * 114 + k * 331) & 1023);
      const h = hash32(k * 16 + n);
      const wd = 9 + (h & 7), vy = 11 + ((h >>> 4) & 7);
      const lean = (((st.wg + 3000) * ge) >> 14) * 6 >> 4;
      const x = gx * 256 + 256 + ((u * wd * 256) >> 10) + ((((u * u) >> 10) * lean) >> 10);
      const y = (gy - 4) * 256 - ((u * vy * 256) >> 10) + ((((u * u) >> 10) * vy * 256) >> 10);
      const a = ((1023 - u) * (150 + (((h >>> 8) & 63))) >> 10);
      stamp(fb, x, y, (a * 160) >> 8, (a * 230) >> 8, (a * 240) >> 8);
    }
  }

  // the rope, with a glint running along it at the rope's own speed
  for (let j = 0; j < ns; j++) {
    const X = st.px[j] + ((st.bmp[j] * st.swa[st.spn[j]]) >> 8), Y = st.py[j];
    const glint = ((((j * 256 - st.rp) & 2047) < 640) ? 1 : 0);
    if (glint) stamp(fb, X, Y, 90, 106, 146);
    else stamp(fb, X, Y, 44, 56, 92);
  }

  // the towers
  for (let k = 1; k <= st.T; k++) {
    const ux = st.tvx[k], uy = st.tvy[k];
    const dx = ux + st.ox, dy = uy + st.oy;
    const mx = (ux + dx) >> 1, my = (uy + dy) >> 1;
    const gx = clampi(mx >> 8, 0, W - 1);
    line(fb, mx - 512, G[gx] * 256, mx, my, 34, 44, 76);
    line(fb, ux, uy, dx, dy, 30, 40, 70);
    rect(fb, (ux >> 8) - 1, (uy >> 8) - 1, 3, 2, 96, 116, 164);
    rect(fb, (dx >> 8) - 1, (dy >> 8) - 1, 3, 2, 96, 116, 164);
    const on = ((st.c7 >>> 22) + k * 211) & 1023;
    if (on < 300) rect(fb, (ux >> 8) - 1, (uy >> 8) - 3, 2, 2, 255, 24, 24);
    else rect(fb, (ux >> 8) - 1, (uy >> 8) - 3, 2, 2, 90, 10, 14);
  }

  // the bullwheels turn at the rope's speed
  {
    const an = ((st.rq * 163) >> 10) & 1023;
    for (let wl = 0; wl < 2; wl++) {
      const cx = wl ? st.cux : st.clx, cy = wl ? st.cuy : st.cly;
      rect(fb, (cx >> 8) - 1, (cy >> 8) - 1, 2, 2, 120, 140, 190);
      for (let sp = 0; sp < 3; sp++) {
        const a = (an + sp * 341) & 1023;
        const c = SIN[(a + 256) & 1023], sn = SIN[a];
        for (let rr = 1; rr <= 3; rr++) stamp(fb, cx + ((c * rr * 256) >> 14), cy + ((sn * rr * 256) >> 14), 52, 64, 100);
      }
    }
  }

  // the chairs
  for (let i = 0; i < NCH; i++) {
    if (!st.on[i]) continue;
    const al = st.al[i];
    const cx = cxs[i], cy = cys[i];
    const j = st.q[i] >> 8;
    const px = (st.px[j] + ((st.bmp[j] * st.swa[st.spn[j]]) >> 8) + 128) >> 8, py = (st.py[j] + 128) >> 8;
    const bx = ((cx + 128) >> 8) - (w >> 1), by = ((cy + 128) >> 8) + HG;
    const bxc = bx + (w >> 1);
    for (let r = 0; r < HG; r++) {
      const x = px + ((((bxc - px) * (r + 1)) / HG) | 0), y = py + r + 1;
      rect(fb, x, y, 1, 1, (90 * al) >> 8, (108 * al) >> 8, (150 * al) >> 8);
    }
    const fq = st.fsp[j];
    if (fq > 160) {
      const sp = fq - 160;
      for (let k = 1; k <= 3; k++) {
        const jj = (j - k * 2 + ns * 2) % ns;
        const a = (sp * (4 - k) * al) >> 10;
        stamp(fb, cx + st.px[jj] - st.px[j], by * 256 + 128 + st.py[jj] - st.py[j], (255 * a) >> 8, (176 * a) >> 8, (64 * a) >> 8);
      }
    }
    if (st.seats === 6) rect(fb, bx + 1, by - 1, w - 2, 1, (60 * al) >> 8, (190 * al) >> 8, (200 * al) >> 8);
    for (let k = 0; k < w; k++)
      rect(fb, bx + k, by, 1, 1, (255 * al) >> 8, ((k & 1 ? 150 : 214) * al) >> 8, ((k & 1 ? 44 : 100) * al) >> 8);
    rect(fb, bx, by + 1, w, 2, (240 * al) >> 8, (164 * al) >> 8, (52 * al) >> 8);
    rect(fb, bx, by + 3, w, 1, (206 * al) >> 8, (132 * al) >> 8, (40 * al) >> 8);
    for (let k = 0; k < st.seats; k++)
      if (st.mask[i] & (1 << k)) rect(fb, bx + k * 2, by + 1, 2, 2, (14 * al) >> 8, (10 * al) >> 8, (34 * al) >> 8);
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
