// ===== Patternflow pattern =====
// Title:   Kink Bands
// Family:  kinkband
// Idea:    A face of finely layered gneiss is squeezed along its layers, the straight stripes fold in sharp kink bands that start, widen and cross in conjugate pairs, and the stack carries them away down the panel.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Kink bands in foliated rock (Ramsay 1962 and Paterson and Weiss 1966, years from memory); the band geometry as one simple shear along each boundary, the conveyor and the drawing are original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Obliquity=0..1, Foliation=1..5, Seeding=1..1.8, Rotation=0..1
//
// Knob 1: Obliquity. How the squeeze meets the layers. At 0, the opening, it comes square on: bands of both senses start, mostly one after the other of the opposite sense, the stripes zigzag and the stack stands upright. As it rises the whole stack tilts, up to 22 degrees at 1, and the bands of the second sense thin out (gone at 0.6) while every new band is of the first sense (by 0.6), so the stripes step across the face in one staircase. The bands also narrow, to 55 percent at 1.
// Knob 2: Foliation. How fine the layering is, 1 to 5. A layer is 5.5 LED thick on average at 1, 4.2 at the opening 2 and 2.5 at 5. Fine layers draw each kink as a crisp zigzag of thin strokes, thick ones as a few broad slabs that swing round the hinge.
// Knob 3: Seeding. How close new bands start, 1 to 1.8. The next band starts a gap above the top one, 18 to 36 LED at 1 and 10 to 20 at 1.8, so one starts about every 9 s at the opening and every 5 s at the top. Seven bands are alive at the opening, five of them on the panel, and all 12 slots at 1.8, eight on the panel, where bands cross each other often.
// Knob 4: Rotation. How far each kink turns the layers. Each band takes a random 62 to 100 percent of the angle: 32 degrees at 0, 34 at the opening 0.06 and 60 at 1, and the boundary tilts half of that off the horizontal. The bands also widen with it, from 8 to 18 LED across at 0 to 16 to 35 at 1.
//
// The picture. The rock face is lit from the left with a low warm light. Layers of pearl, cream, rose-grey and pale blue-grey stand in vertical stripes of uneven thickness, each with a bright lit edge on its left, and one layer in ten is thin graphite. Mica glints slide along the layers. The layers come in decks of ten, shuffled, so the mean brightness of the face stays the same however far the stack has crept. Each of 32 layers also breathes in brightness by 17 percent, over 4 to 11 s. Inside a kink band the layers lean over by the band's angle: a band of the first sense faces the light and is brighter, one of the second sense turns away and goes darker and cooler. Along each boundary runs a hinge line 2.4 LED thick, a cold blue-grey shadow on one side of a band and a catch of bright light on the other.
//
// The geometry is exact for every band. Take layers along y, a band that rotates them by theta, and a boundary at theta/2 from the horizontal: it makes 90 - theta/2 degrees with the layers on both sides, so it bisects the angle between the layer outside and the layer inside. The map that undoes the band is one simple shear along the boundary direction e = (cos(theta/2), -sin(theta/2)). A point at distance r across the band (0 to the band width w) moves back by 2 tan(theta/2) r along e. Layer thickness and layer length are kept, so a layer inside the band is as thick as outside and leans by exactly theta. The layers are continuous across both boundaries, and beyond the band every layer is displaced sideways by 2 sin(theta/2) w. The coordinate across the layers is phi = x - sum 2 sin(theta/2) r and the coordinate along them is psi = y + sum 2 sin^2(theta/2) / cos(theta/2) r, each r clamped to 0..w. Where two bands cross, the shears add to first order, so a crossing is stretched by 1/cos(theta) and not nested. Obliquity turns the stack and every band normal by the same angle before the sums are taken.
//
// The squeeze is a conveyor. Unkinked rock enters at the top and moves down 3 LED a second. A band starts just above the top edge or a few rows inside it, opens over 2.5 to 6.8 s (its angle grows from 0 to its own) and widens over 6 to 16 s (from 4 LED to its width). It is dropped at row 182. So the picture holds bands of every age however long it runs. The sideways offsets add up along the stack, so with one sense the layers walk across the face, and the stack creeps sideways at 0.7 LED a second besides. The first update runs 90 s of the squeeze before the first frame, so the knobs are already in the picture.
//
// Clocks (microseconds, wrapping): the conveyor 3.0 LED/s, the sideways creep 0.7 LED/s, the glints 5.5 LED/s along the layers, the 32 shimmer phases and each band's age. A start draws eight 32-bit numbers, always eight: the gap to the next band, the column, the sense, the angle, the width, the opening time, the widening time and the row at which the next band starts.
//
// The device twin, kink-bands.h, draws the same frames. It builds its tables at load (half-angle sines, the stack tilt, a 2048-entry layer profile, the glints, the shimmer), keeps all state and all per-row work in integers, and takes one esp_random() for each Math.random() in the same order.

const W = 64;
const H = 128;
const NB = 12;
const PRE_STEPS = 900;
const PRE_US = 100000;
const VQ = 12885; // conveyor 3.0 LED/s: (us * VQ) >> 16 is Q16 LED
const GQ = 3060; // creep 0.7 LED/s
const CQ = 24159; // glints 5.5 LED/s
const HZ0 = 39322; // hinge thickness 2.4 LED in Q14
const LA = [92, 78, 44]; // brightness change of each channel per unit of sin(theta), Q8

// half-angle sine and cosine in Q14, index = half-angle in 1/8 degree (up to 30 degrees)
const HSIN = new Int32Array(241);
const HCOS = new Int32Array(241);
for (let i = 0; i <= 240; i++) {
  const a = ((i / 8) * Math.PI) / 180;
  HSIN[i] = Math.round(Math.sin(a) * 16384);
  HCOS[i] = Math.round(Math.cos(a) * 16384);
}

const fl = (a, b) => Math.floor(a / b);

// the tilt of the whole stack, Obliquity: sine and cosine in Q14, index = degrees times four, up to 22
const WSIN = new Int32Array(89);
const WCOS = new Int32Array(89);
for (let i = 0; i <= 88; i++) {
  const a = ((i / 4) * Math.PI) / 180;
  WSIN[i] = Math.round(Math.sin(a) * 16384);
  WCOS[i] = Math.round(Math.cos(a) * 16384);
}

const hash32 = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
};

// the layer profile: 2048 entries round, layers 12 to 30 entries thick, colour and flags packed
// in one word (R | G << 8 | B << 16 | (seam << 5 | id) << 24)
const PROF = new Uint32Array(2048);
{
  const BASE = [
    [182, 184, 192], // pearl
    [204, 196, 190], // cream
    [152, 130, 137], // rose-grey
    [80, 82, 92], // graphite
    [158, 168, 184], // pale blue-grey
  ];
  // the layers come from a deck of ten, each with its own type and thickness: 3 pearl, 2 cream, 2 rose-grey,
  // 1 graphite and 2 blue-grey, shuffled for each ten layers, so the face keeps one mean brightness
  // however far the stack has crept
  const DECK = [0, 0, 0, 1, 1, 2, 2, 3, 4, 4];
  const DTH = [13, 17, 24, 14, 28, 12, 21, 13, 19, 30];
  const deck = new Int32Array(10);
  const dth = new Int32Array(10);
  let pos = 0;
  let li = 0;
  while (pos < 2048) {
    if (li % 10 === 0) {
      for (let i = 0; i < 10; i++) {
        deck[i] = DECK[i];
        dth[i] = DTH[i];
      }
      for (let i = 9; i > 0; i--) {
        const j = hash32(fl(li, 10) * 131 + i * 17 + 9) % (i + 1);
        const tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
        const tt = dth[i];
        dth[i] = dth[j];
        dth[j] = tt;
      }
    }
    const r3 = hash32(li * 7 + 3);
    const type = deck[li % 10];
    let t = dth[li % 10];
    if (pos + t > 2048) t = 2048 - pos;
    const jit = (r3 % 17) - 8;
    for (let k = 0; k < t; k++) {
      const gf = 266 - ((fl(k * 256, t) * 20) >> 8);
      let seam = 0;
      if (type !== 3) seam = k === 0 ? 3 : k === 1 ? 2 : k === 2 ? 1 : 0;
      const edge = k >= t - 2 ? 210 : 256;
      let word = 0;
      for (let c = 0; c < 3; c++) {
        let v = BASE[type][c] + jit;
        v = (((v * gf) >> 8) * edge) >> 8;
        word |= (v < 0 ? 0 : v > 255 ? 255 : v) << (8 * c);
      }
      word |= ((seam << 5) | (li & 31)) << 24;
      PROF[pos + k] = word >>> 0;
    }
    pos += t;
    li++;
  }
}

// pearl shimmer: a sine over 256 steps, and for each of 32 layer ids a phase and a rate (4 to 11 s a turn)
const SHS = new Int32Array(256);
for (let i = 0; i < 256; i++) SHS[i] = Math.round(Math.sin((i * 2 * Math.PI) / 256) * 16384);
const SHR = new Int32Array(32);
const SHP0 = new Uint32Array(32);
for (let id = 0; id < 32; id++) {
  const h = hash32(id * 53 + 11);
  SHR[id] = Math.floor(4295 / (4 + (h % 8)));
  SHP0[id] = hash32(id * 77 + 3);
}

// glints: for each of 32 layer ids a ring of 128 along the layer, with streaks 3 to 7 long
const GL = new Uint8Array(32 * 128);
for (let id = 0; id < 32; id++)
  for (let n = 0; n < 7; n++) {
    const h = hash32(id * 131 + n * 17 + 5);
    const s = h % 128;
    const len = 3 + ((h >>> 8) % 5);
    const amp = 140 + ((h >>> 16) % 116);
    for (let i = 0; i < len; i++) {
      const v = Math.floor((amp * (len - Math.abs(2 * i - (len - 1)))) / len);
      const p = id * 128 + ((s + i) & 127);
      if (v > GL[p]) GL[p] = v;
    }
  }

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const clampq = (v) => (v < 0 ? 0 : v > 65536 ? 65536 : v);
const smooth = (a) => fl(fl(a * a, 65536) * (196608 - 2 * a), 65536);

function newState() {
  return {
    ready: false,
    act: new Uint8Array(NB),
    cx: new Int32Array(NB),
    cy: new Int32Array(NB),
    sg: new Int8Array(NB),
    rth: new Int32Array(NB),
    wt: new Int32Array(NB),
    tOp: new Int32Array(NB),
    tWd: new Int32Array(NB),
    age: new Int32Array(NB),
    gap: 26 * 65536,
    thr: -10 * 65536,
    k3q: 1000,
    shp: new Uint32Array(SHP0),
    lastSg: 1,
    yacc: 0,
    clk: 0,
    gd: 0,
    k1q: 0,
    wf: 1000,
    ws: 0,
    wc: 16384,
    ee: 768,
    th4: 100,
    // per frame, per visible band
    nb: 0,
    BMX: new Int32Array(NB), BMY: new Int32Array(NB), BS0: new Int32Array(NB), BW: new Int32Array(NB), BHZ: new Int32Array(NB),
    BK: new Int32Array(NB), BKY: new Int32Array(NB), BKMX: new Int32Array(NB), BKYMX: new Int32Array(NB),
    BDF: new Int32Array(NB), BPF: new Int32Array(NB),
    ZM: new Int32Array(NB * 12), ZA: new Int32Array(NB * 12),
  };
}

// a new band at a weak spot, eight draws always; the draws also fix the gap above it and the row
// at which the band after it will start
function nucleate(st, slot, y0) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32(), r5 = rnd32(), r6 = rnd32(), r7 = rnd32(), r8 = rnd32();
  st.gap = fl(26 * 65536 * (700 + (r1 % 700)), st.k3q);
  st.thr = (-22 + (r8 % 30)) * 65536;
  // at Obliquity 0 a band is mostly of the other sense than the last one; at 1 always the first sense
  const kb = st.k1q * 1700 > 1000000 ? 1000 : fl(st.k1q * 1700, 1000);
  const pplus = fl((st.lastSg > 0 ? 200 : 800) * (1000 - kb), 1000) + kb;
  st.act[slot] = 1;
  st.cx[slot] = r2 % 64;
  st.cy[slot] = y0;
  st.sg[slot] = r3 % 1000 < pplus ? 1 : -1;
  st.lastSg = st.sg[slot];
  st.rth[slot] = 158 + ((r4 >>> 24) * 98 >> 8);
  st.wt[slot] = 160 + (((r5 >>> 24) * 192) >> 8);
  st.tOp[slot] = 2500000 + (r6 >>> 24) * 17000;
  st.tWd[slot] = 6000000 + (r7 >>> 24) * 40000;
  st.age[slot] = 0;
}

function step(st, us) {
  const dy = fl(us * VQ, 65536);
  st.yacc = (st.yacc + dy) >>> 0;
  st.gd = (st.gd + fl(us * GQ, 65536)) | 0;
  st.clk = (st.clk + fl(us * CQ, 65536)) >>> 0;
  for (let i = 0; i < NB; i++)
    if (st.act[i]) {
      st.cy[i] += dy;
      st.age[i] += us;
      if (st.cy[i] >> 16 > 182) st.act[i] = 0;
    }
  for (let i = 0; i < 32; i++) st.shp[i] = (st.shp[i] + Math.imul(us, SHR[i])) >>> 0;
  // the next band starts one gap above the top one, when that gap has come down to its start row
  let slot = -1, top = 2147483647;
  for (let i = 0; i < NB; i++) {
    if (st.act[i]) top = st.cy[i] < top ? st.cy[i] : top;
    else if (slot < 0) slot = i;
  }
  if (slot >= 0) {
    const yn = top === 2147483647 ? st.thr : top - st.gap;
    if (yn >= st.thr) nucleate(st, slot, yn);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 1, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1 ? 1 : kv[1] > 5 ? 5 : kv[1];
  const k3 = kv[2] < 1 ? 1 : kv[2] > 1.8 ? 1.8 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.k1q = Math.floor(k1 * 1000 + 0.5);
  const k2q = Math.floor(k2 * 1000 + 0.5);
  const k3q = Math.floor(k3 * 1000 + 0.5);
  const k4q = Math.floor(k4 * 1000 + 0.5);
  st.ee = fl((2500 + k2q) * 256 + 500, 1000);
  st.th4 = 130 + fl(110 * k4q + 500, 1000);
  st.k3q = k3q;
  st.wf = fl((800 + fl(800 * k4q, 1000)) * (1000 - fl(450 * st.k1q, 1000)), 1000);
  const w4 = fl(88 * st.k1q, 1000);
  st.ws = WSIN[w4];
  st.wc = WCOS[w4];
  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < PRE_STEPS; i++) step(st, PRE_US);
  }
  step(st, Math.round(dt * 1e6));
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;

  // each band this frame
  const minor = st.k1q >= 600 ? 0 : fl((600 - st.k1q) * 65536, 600);
  let nb = 0;
  for (let b = 0; b < NB; b++) {
    if (!st.act[b]) continue;
    const o = smooth(clampq(fl(st.age[b] * 65536, st.tOp[b])));
    const gw = smooth(clampq(fl(st.age[b] * 65536, st.tWd[b])));
    const amp = st.sg[b] > 0 ? 65536 : minor;
    let hi = fl(fl(st.th4 * st.rth[b], 256) * o, 65536);
    hi = fl(hi * amp, 65536);
    if (hi < 1) continue;
    const sh = HSIN[hi], ch = HCOS[hi], sgn = st.sg[b];
    const mx0 = sgn * sh, my0 = ch;
    const kap = 2 * mx0;
    // the band's normal turned with the stack
    const mx = fl(st.wc * mx0 + st.ws * my0, 16384), my = fl(st.wc * my0 - st.ws * mx0, 16384);
    const ky = fl(2 * sh * sh, ch);
    const wq4 = 64 + fl((fl(st.wt[b] * st.wf, 1000) - 64) * gw, 65536);
    const Wd = wq4 * 1024;
    const hz = HZ0 * 3 > Wd ? fl(Wd, 3) : HZ0;
    const n = nb++;
    st.BMX[n] = mx;
    st.BMY[n] = my;
    st.BS0[n] = mx * st.cx[b] + fl(my * st.cy[b], 65536) - (Wd >> 1);
    st.BW[n] = Wd;
    st.BHZ[n] = hz;
    st.BK[n] = kap;
    st.BKY[n] = ky;
    st.BKMX[n] = fl(kap * mx, 4096);
    st.BKYMX[n] = fl(ky * mx, 4096);
    st.BDF[n] = fl(kap * Wd, 4096);
    st.BPF[n] = fl(ky * Wd, 4096);
    // shading: tilt of the layers, and the hinge lines scaled by how far the band has opened
    const sth = sgn * fl(2 * sh * ch, 16384);
    const cm1 = -fl(2 * sh * sh, 16384);
    const dsin0 = fl(st.ws * cm1 + st.wc * sth, 16384);
    const dsin = dsin0 > 0 ? fl(dsin0 * 10, 16) : dsin0;
    let hs = hi * 683;
    hs = hs > 65536 ? 65536 : hs;
    hs = fl(hs * o, 65536);
    hs = fl(hs * (Wd >= 131072 ? 65536 : fl(Wd * 65536, 131072)), 65536);
    for (let c = 0; c < 3; c++) {
      const tilt = fl(dsin * LA[c], 16384);
      const dark = fl((c === 0 ? -90 : c === 1 ? -80 : -62) * hs, 65536);
      const bright = fl((c === 0 ? 72 : c === 1 ? 64 : 52) * hs, 65536);
      const darkA = fl((c === 0 ? 0 : c === 1 ? 2 : 6) * hs, 65536);
      const brightA = fl((c === 0 ? 14 : c === 1 ? 12 : 8) * hs, 65536);
      const h1 = sgn > 0 ? dark : bright, h3 = sgn > 0 ? bright : dark;
      const a1 = sgn > 0 ? darkA : brightA, a3 = sgn > 0 ? brightA : darkA;
      st.ZM[n * 12 + 4 + c] = tilt + h1;
      st.ZM[n * 12 + 8 + c] = tilt;
      st.ZM[n * 12 + c] = tilt + h3;
      st.ZA[n * 12 + 4 + c] = a1;
      st.ZA[n * 12 + 8 + c] = 0;
      st.ZA[n * 12 + c] = a3;
    }
  }
  st.nb = nb;
  // ZM layout per band: zone 3 at 0, zone 1 at 4, zone 2 at 8
  const zOff = (z) => (z === 3 ? 0 : z === 1 ? 4 : 8);

  const ee = st.ee;
  const SHM = new Int32Array(32);
  for (let i = 0; i < 32; i++) SHM[i] = 256 + ((44 * SHS[st.shp[i] >>> 24]) >> 14);
  const ws4 = st.ws * 4, wc4 = st.wc * 4;
  const bm0 = fl(st.ws * LA[0], 32768), bm1 = fl(st.ws * LA[1], 32768), bm2 = fl(st.ws * LA[2], 32768);
  const ysin = fl(st.yacc * st.ws, 16384), ycos = fl(st.yacc * st.wc, 16384);
  const AN = new Int32Array(NB), AU = new Int32Array(NB), ZN = new Int32Array(NB);
  const CT = new Int32Array(NB), CS = new Int32Array(NB), CP = new Int32Array(NB), CSP = new Int32Array(NB);
  const ECOL = new Int32Array(64 + 8), EK = new Int32Array(64 + 8), ED = new Int32Array(64 + 8);
  const TJ = [0, 0, 0, 0];
  const msum = [256, 256, 256], asum = [0, 0, 0];

  for (let y = 0; y < H; y++) {
    let phi0 = 0, psi0 = 0, na = 0;
    for (let n = 0; n < nb; n++) {
      const ua = st.BMY[n] * y - st.BS0[n];
      const ub = ua + st.BMX[n] * 63;
      const lo = ua < ub ? ua : ub, hi = ua < ub ? ub : ua;
      if (hi <= 0) continue;
      if (lo >= st.BW[n]) {
        phi0 -= st.BDF[n];
        psi0 += st.BPF[n];
        continue;
      }
      AN[na] = n;
      AU[na] = ua;
      na++;
    }
    // running sums at column 0
    let A = 0, B = 0, SL = 0, SP = 0;
    msum[0] = 256 + bm0; msum[1] = 256 + bm1; msum[2] = 256 + bm2;
    asum[0] = asum[1] = asum[2] = 0;
    let ne = 0;
    for (let k = 0; k < na; k++) {
      const n = AN[k], ua = AU[k], mx = st.BMX[n], Wd = st.BW[n], hz = st.BHZ[n];
      TJ[0] = 0; TJ[1] = hz; TJ[2] = Wd - hz; TJ[3] = Wd;
      let z = 0;
      for (let j = 0; j < 4; j++) if (ua >= TJ[j]) z++;
      ZN[k] = z;
      for (let j = 0; j < 4; j++) {
        const t = TJ[j];
        let c = 0;
        let d = 0;
        if (mx > 0) {
          if (ua < t) {
            c = fl(t - ua + mx - 1, mx);
            d = 1;
          }
        } else if (mx < 0 && ua >= t) {
          c = fl(ua - t, -mx) + 1;
          d = -1;
        }
        if (d !== 0 && c <= 63) {
          // insertion by column
          let p = ne++;
          while (p > 0 && ECOL[p - 1] > c) {
            ECOL[p] = ECOL[p - 1]; EK[p] = EK[p - 1]; ED[p] = ED[p - 1];
            p--;
          }
          ECOL[p] = c; EK[p] = k; ED[p] = d;
        }
      }
      const cu = ua < 0 ? 0 : ua > Wd ? Wd : ua;
      const D = fl(st.BK[n] * cu, 4096), Pd = fl(st.BKY[n] * cu, 4096);
      const inside = z >= 1 && z <= 3;
      CS[k] = inside ? st.BKMX[n] : 0;
      CSP[k] = inside ? st.BKYMX[n] : 0;
      CT[k] = D;
      CP[k] = Pd;
      A += D; B += Pd; SL += CS[k]; SP += CSP[k];
      if (inside) {
        const o = n * 12 + zOff(z);
        for (let c = 0; c < 3; c++) { msum[c] += st.ZM[o + c]; asum[c] += st.ZA[o + c]; }
      }
    }
    let cur = 0, e = 0;
    for (;;) {
      const nextc = e < ne ? ECOL[e] : 64;
      if (nextc > cur) {
        // emit columns cur .. nextc - 1
        const phi = cur * wc4 - y * ws4 + phi0 - A - SL * cur;
        const psi = cur * ws4 + y * wc4 + psi0 + B + SP * cur;
        const dphi = wc4 - SL;
        let T = fl((phi - st.gd + ysin) * ee, 256) | 0;
        const dT = fl(dphi * ee, 256) | 0;
        let S = (psi - ycos + st.clk) | 0;
        const dS = ws4 + SP;
        const mR = msum[0] < 0 ? 0 : msum[0] > 292 ? 292 : msum[0], mG = msum[1] < 0 ? 0 : msum[1] > 288 ? 288 : msum[1], mB = msum[2] < 0 ? 0 : msum[2] > 278 ? 278 : msum[2];
        const aR = asum[0], aG = asum[1], aB = asum[2];
        for (let x = cur; x < nextc; x++) {
          const w = PROF[(T >>> 16) & 2047];
          const f = w >>> 24;
          const boost = ((GL[((f & 31) << 7) | ((S >>> 16) & 127)] * (f >> 5) * 100) >> 10);
          const m = SHM[f & 31];
          let r = (((((w & 255) * mR) >> 8) * m) >> 8) + aR + boost;
          let g = (((((w >> 8) & 255) * mG) >> 8) * m >> 8) + aG + boost;
          let b = (((((w >> 16) & 255) * mB) >> 8) * m >> 8) + aB + boost;
          display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
          T = (T + dT) | 0;
          S = (S + dS) | 0;
        }
      }
      if (e >= ne) break;
      cur = nextc;
      while (e < ne && ECOL[e] === cur) {
        const k = EK[e], n = AN[k], dz = ED[e];
        const z0 = ZN[k], z1 = z0 + dz;
        ZN[k] = z1;
        if (z0 >= 1 && z0 <= 3) {
          const o = n * 12 + zOff(z0);
          for (let c = 0; c < 3; c++) { msum[c] -= st.ZM[o + c]; asum[c] -= st.ZA[o + c]; }
        }
        if (z1 >= 1 && z1 <= 3) {
          const o = n * 12 + zOff(z1);
          for (let c = 0; c < 3; c++) { msum[c] += st.ZM[o + c]; asum[c] += st.ZA[o + c]; }
        }
        const u = AU[k] + st.BMX[n] * cur;
        const cu = u < 0 ? 0 : u > st.BW[n] ? st.BW[n] : u;
        const ins = z1 >= 1 && z1 <= 3;
        const s1 = ins ? st.BKMX[n] : 0, s2 = ins ? st.BKYMX[n] : 0;
        const ct = fl(st.BK[n] * cu, 4096) - s1 * cur;
        const cp = fl(st.BKY[n] * cu, 4096) - s2 * cur;
        A += ct - CT[k];
        B += cp - CP[k];
        SL += s1 - CS[k];
        SP += s2 - CSP[k];
        CT[k] = ct;
        CP[k] = cp;
        CS[k] = s1;
        CSP[k] = s2;
        e++;
      }
    }
  }
}
