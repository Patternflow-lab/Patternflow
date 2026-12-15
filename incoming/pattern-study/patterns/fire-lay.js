// ===== Patternflow pattern =====
// Title:   Fire Lay
// Family:  firelay
// Idea:    A wood fire seen along its logs, end-on, where a flame can only stand in the gap between two logs that face each other, so the fire lives in the cracks of the pile, moves as the logs burn thin and their gaps open, and when a log burns through the pile settles, throws up sparks, and a new log is laid on top.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the radiant feedback between facing fuel surfaces that keeps a fire going (one log alone goes out, two burn, three make a fire), with flames drawn as rising heat particles squeezed round the logs; original code, pattern round 496
// Round:   496
// ===============================
// @matrix 64x128
// @knobs Spacing=-1..1, Logs=0..4, Damp=-1..1, Draught=-1..1
//
// Knob 1: Spacing. How far apart the bottom logs are laid: at -1 they touch, so every flame is choked into a thin lick at a crack and the pile mostly glows and smokes, at the opening a finger's width apart, where the flames stand tallest, at 1 wide apart, so the bottom logs burn alone and weak and the logs above drop deep into the notch between them.
// Knob 2: Logs. How many logs the fire is kept at: three at 0, five at the opening, eight at 4, a pile that stands half the panel high.
// Knob 3: Damp. How wet the wood is: at -1 bone dry, bright and quick, popping sparks, at the opening seasoned, at 1 green wood that hisses, froths at its ends, steams and smokes and only slowly catches.
// Knob 4: Draught. How much air the fire draws: at -1 a closed damper, tall lazy red flames that leave soot, at the opening an open hearth, at 1 a bellows, short roaring yellow-white flames with blue roots, a white-hot bed and fast sparks.
//
// What the picture is. A small fire seen along its logs, so each log is a disc of end grain, pale wood with growth rings and a pith, charring from its rim inward as it burns, the char crazed into glowing cracks. The bottom logs lie on a bed of embers, the next ones sit in the notches between them. Flames rise only where two logs face each other across a small gap, or where a log meets the bed: there the two surfaces heat each other, and a log with nothing facing it cools to a smoulder. The flames climb through the gaps, wrap round the logs above and gather into one body over the pile. Logs burn thin, the gaps open and the flame moves; a log that burns through drops into the bed in a burst of sparks and the pile settles; a hand lays a new log on top, which steams, smokes and then catches.
// The model. Everything is integers, sixty steps a second, positions in 256ths of an LED. Logs are discs that fall, rest on each other and on the bed and are raked toward slots along the bottom. Each step every pair of logs closer than ten LEDs heats each other by a feedback that peaks at a gap of three LEDs, and the hotter of the two pair's coolest log sends flame particles up out of the gap. The particles rise, wander, are drawn together over the pile and pushed out of the logs, and cool. A frame stamps each particle's heat into a buffer through a baked kernel, reads it through a fire palette set by the draught, and lights the log faces by a blurred copy of the same heat.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, sixty a second
const PRESTEPS = 1500; // steps run before the first frame, 25 s
const GROUND = 114; // the first row of the ember bed
const GY = GROUND * 256;
const ND = 10; // logs at most
const NP = 768; // flame, smoke and steam particles at most
const NS = 128; // sparks at most
const BW = 16; // the blurred heat, a quarter size each way
const BH = 32;

// -------- tables --------

const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sinT = (a) => SIN[(a >> 8) & 4095]; // a in 2^20ths of a turn, 16384 at the top
const cosT = (a) => SIN[((a >> 8) + 1024) & 4095];

function isqrt(v) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// two facing surfaces by their gap in eighths of an LED, 0..80. FG, the heat each throws on the other: 256 touching, 0 at ten LEDs.
// FE, the air that reaches between them: 24 touching, all of it from three LEDs.
const FG = new Int32Array(81);
const FE = new Int32Array(81);
for (let i = 0; i <= 80; i++) {
  FG[i] = Math.floor((256 * (80 - i)) / 80);
  FE[i] = i < 24 ? 24 + Math.floor((232 * i * (48 - i)) / 576) : 256;
}

// a particle's kernel, (1 - q)^2 by q in 256ths of its radius squared
const KER = new Int32Array(257);
for (let q = 0; q <= 256; q++) KER[q] = ((256 - q) * (256 - q)) >> 8;

// a flame particle's kernel baked for four ages and sixteen places within an LED, 8 x 12 cells each,
// the cell three left and five up from the one the particle is just past; an older flame is wider and drawn out upward
const KC = [400, 540, 660, 760];
const KV = [256, 256, 320, 400]; // how far up and down against across, in 256ths
const KK0 = [-1, -1, -2, -2];
const KK1 = [2, 2, 3, 3];
const KJ0 = [-1, -1, -2, -4];
const KJ1 = [2, 2, 3, 5];
const KT = new Int32Array(4 * 16 * 96);
const ROWH = new Uint8Array(H); // rows a flame was stamped on this frame
for (let c = 0; c < 4; c++) {
  const R2 = (KC[c] * KC[c]) >> 8;
  const inv = Math.floor(16777216 / R2);
  for (let sy = 0; sy < 4; sy++)
    for (let sx = 0; sx < 4; sx++)
      for (let j = 0; j < 12; j++)
        for (let k = 0; k < 8; k++) {
          const ex = (k - 3) * 256 - (sx * 64 + 32);
          const ey = ((((j - 5) * 256 - (sy * 64 + 32)) * 256) / KV[c]) | 0;
          const d2 = ((ey * ey) >> 8) + ((ex * ex) >> 8);
          KT[((c * 4 + sy) * 4 + sx) * 96 + j * 8 + k] = d2 >= R2 ? 0 : KER[(d2 * inv) >> 16];
        }
}

// distance from a disc's centre in sixteenths of an LED, for whole-LED offsets -24..24
const DT = new Int32Array(49 * 49);
for (let y = -24; y <= 24; y++) for (let x = -24; x <= 24; x++) DT[(y + 24) * 49 + x + 24] = isqrt((x * x + y * y) * 256);

// growth rings: dark latewood a quarter of each ring
const RINGS = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const f = i & 63;
  RINGS[i] = f < 12 ? 120 + f * 6 : f < 52 ? 200 + Math.floor(((f - 12) * 56) / 40) : 256 - (f - 52) * 12;
}

// end grain of eight woods: birch, oak, pine, cherry, ash, walnut, beech, alder
const WOOD = [236, 208, 160, 220, 164, 100, 240, 190, 116, 214, 130, 84, 228, 200, 148, 176, 116, 72, 222, 170, 120, 226, 150, 92];

// a 32 x 32 tile of crazed char: 255 on a crack, falling off over an LED
const CRACK = new Uint8Array(32 * 32);
// a 64 x 14 tile of the ember bed: lumps and the glowing crevices between them
const BEDC = new Uint8Array(64 * 14);
const BEDL = new Uint8Array(64 * 14);
{
  let s = 0x2545f491;
  const nx = () => {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    return s;
  };
  // crack cells: a jittered 6 x 6 grid on the torus
  const cx = new Int32Array(36);
  const cy = new Int32Array(36);
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 6; i++) {
      cx[j * 6 + i] = i * 85 + 10 + ((nx() >>> 16) % 64); // 16ths of an LED, cell 5.33 LEDs
      cy[j * 6 + i] = j * 85 + 10 + ((nx() >>> 16) % 64);
    }
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      let a = 1 << 30;
      let b = 1 << 30;
      for (let k = 0; k < 36; k++) {
        let dx = Math.abs(x * 16 + 8 - cx[k]);
        let dy = Math.abs(y * 16 + 8 - cy[k]);
        if (dx > 256) dx = 512 - dx;
        if (dy > 256) dy = 512 - dy;
        const d = dx * dx + dy * dy;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      const e = isqrt(b) - isqrt(a); // sixteenths of an LED
      CRACK[y * 32 + x] = e < 20 ? 255 - e * 12 : 0;
    }
  // bed lumps: a jittered grid of 16 x 3 on a 64 x 14 strip
  const lx = new Int32Array(64);
  const ly = new Int32Array(64);
  const lr = new Int32Array(64);
  for (let k = 0; k < 64; k++) {
    lx[k] = (k & 15) * 64 + ((nx() >>> 16) % 48); // 16ths
    ly[k] = (k >> 4) * 60 + ((nx() >>> 16) % 48);
    lr[k] = 128 + ((nx() >>> 16) % 160);
  }
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 64; x++) {
      let a = 1 << 30;
      let b = 1 << 30;
      for (let k = 0; k < 64; k++) {
        let dx = Math.abs(x * 16 + 8 - lx[k]);
        if (dx > 512) dx = 1024 - dx;
        const dy = y * 16 + 8 - ly[k];
        const d = Math.floor(((dx * dx + dy * dy) * 160) / lr[k]);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      const e = isqrt(b) - isqrt(a);
      BEDC[y * 64 + x] = e < 24 ? 255 - e * 10 : 0;
      BEDL[y * 64 + x] = Math.max(0, 255 - isqrt(a));
    }
}

// palettes, 256 entries of r, g, b
const EMB = new Uint8Array(256 * 3);
const FIRE = new Uint8Array(256 * 3);
function ramp(out, pts) {
  for (let p = 0; p + 1 < pts.length; p++) {
    const [i0, r0, g0, b0] = pts[p];
    const [i1, r1, g1, b1] = pts[p + 1];
    for (let i = i0; i <= i1; i++) {
      const f = Math.floor(((i - i0) * 256) / (i1 - i0));
      out[i * 3] = r0 + (((r1 - r0) * f) >> 8);
      out[i * 3 + 1] = g0 + (((g1 - g0) * f) >> 8);
      out[i * 3 + 2] = b0 + (((b1 - b0) * f) >> 8);
    }
  }
}
ramp(EMB, [
  [0, 0, 0, 0],
  [60, 96, 6, 0],
  [140, 220, 46, 0],
  [210, 255, 128, 18],
  [255, 255, 214, 120],
]);
const FIRE_LO = new Uint8Array(256 * 3);
const FIRE_MID = new Uint8Array(256 * 3);
const FIRE_HI = new Uint8Array(256 * 3);
ramp(FIRE_LO, [
  [0, 0, 0, 0],
  [40, 120, 6, 0],
  [100, 222, 44, 0],
  [170, 255, 110, 8],
  [255, 255, 180, 50],
]);
ramp(FIRE_MID, [
  [0, 0, 0, 0],
  [30, 140, 10, 0],
  [80, 240, 66, 0],
  [150, 255, 156, 18],
  [210, 255, 222, 96],
  [255, 255, 248, 196],
]);
ramp(FIRE_HI, [
  [0, 0, 0, 0],
  [25, 160, 18, 0],
  [70, 255, 108, 8],
  [130, 255, 198, 56],
  [190, 255, 244, 166],
  [255, 255, 255, 236],
]);

const HEAT = new Uint16Array(N); // flame heat this frame
const BLU = new Uint16Array(N); // the blue roots
const SMQ = new Int32Array(BW * BH); // smoke and steam, a quarter size like the blurred heat
const SMT = new Int32Array(BW * BH);
const BLM = new Int32Array(BW * BH); // the blurred heat
// each column's blurred cell to the left and how far toward the next, the same for rows
const XA = new Int32Array(W);
const XW = new Int32Array(W);
const YA = new Int32Array(H);
const YW = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const fx = x * 64 + 32 - 128;
  XA[x] = fx < 0 ? 0 : Math.min(BW - 2, fx >> 8);
  XW[x] = fx < 0 ? 0 : fx >> 8 >= BW - 1 ? 256 : fx & 255;
}
for (let y = 0; y < H; y++) {
  const fy = y * 64 + 32 - 128;
  YA[y] = fy < 0 ? 0 : Math.min(BH - 2, fy >> 8);
  YW[y] = fy < 0 ? 0 : fy >> 8 >= BH - 1 ? 256 : fy & 255;
}
// a quarter-size buffer read at an LED
// down first, then across, so a whole row can share the first step (rowQ)
function atQ(q, x, y) {
  const o = YA[y] * BW + XA[x];
  const wy = YW[y];
  const a = q[o] + (((q[o + BW] - q[o]) * wy) >> 8);
  const b = q[o + 1] + (((q[o + BW + 1] - q[o + 1]) * wy) >> 8);
  return a + (((b - a) * XW[x]) >> 8);
}
// one row of a quarter-size buffer taken down to row y, for reading across with atRow
const SR = new Int32Array(BW);
const BR = new Int32Array(BW);
function rowQ(q, y, out) {
  const o = YA[y] * BW;
  const wy = YW[y];
  let top = 0;
  for (let bx = 0; bx < BW; bx++) {
    const v = q[o + bx] + (((q[o + BW + bx] - q[o + bx]) * wy) >> 8);
    out[bx] = v;
    if (v > top) top = v;
  }
  return top; // nothing read across this row is more
}
function atRow(r, x) {
  const a = r[XA[x]];
  return a + (((r[XA[x] + 1] - a) * XW[x]) >> 8);
}
// two passes of 1 2 1 each way over a quarter-size buffer
function blurQ(q) {
  for (let pass = 0; pass < 2; pass++) {
    for (let by = 0; by < BH; by++)
      for (let bx = 0; bx < BW; bx++) {
        const o = by * BW + bx;
        SMT[o] = (q[bx > 0 ? o - 1 : o] + 2 * q[o] + q[bx < BW - 1 ? o + 1 : o]) >> 2;
      }
    for (let by = 0; by < BH; by++)
      for (let bx = 0; bx < BW; bx++) {
        const o = by * BW + bx;
        q[o] = (SMT[by > 0 ? o - BW : o] + 2 * SMT[o] + SMT[by < BH - 1 ? o + BW : o]) >> 2;
      }
  }
}
const FB = new Uint8Array(N * 3);
const AX = new Int32Array(ND); // the logs in the fire this step, for the flame to slide round
const AY = new Int32Array(ND);
const AR = new Int32Array(ND);

// -------- state --------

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
const between = (st, lo, hi) => lo + rndInt(st, hi - lo + 1);

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    fk4: -99999, // the draught the fire palette was built for
    steps: 0,
    n: 5,
    full: 1,
    refuel: 0,
    bed: 2400,
    lay: 32 * 256, // the middle of the lay, which the hand drifts over minutes
    choke: 0, // how short of air the pile is, 0..152
    top: GY,
    // logs
    da: new Int32Array(ND), // 0 none, 1 in the fire, 2 lifted out
    dx: new Int32Array(ND),
    dy: new Int32Array(ND),
    dpx: new Int32Array(ND),
    dpy: new Int32Array(ND),
    dr: new Int32Array(ND), // radius, 65536ths of an LED
    dt: new Int32Array(ND), // temperature, 0..4096
    dm: new Int32Array(ND), // moisture, 0..4096
    dc: new Int32Array(ND), // char depth from the rim, 65536ths of an LED
    dl: new Int32Array(ND), // landing: 1 while it falls
    dsd: new Int32Array(ND), // texture seed
    // particles
    pn: 0,
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    pvx: new Int32Array(NP),
    pvy: new Int32Array(NP),
    ph: new Int32Array(NP), // heat
    pa: new Int32Array(NP), // age in steps
    pk: new Int32Array(NP), // 0 flame, 1 smoke, 2 steam
    pp: new Int32Array(NP), // phase
    // sparks
    sn: 0,
    sx: new Int32Array(NS),
    sy: new Int32Array(NS),
    svx: new Int32Array(NS),
    svy: new Int32Array(NS),
    sl: new Int32Array(NS),
    // the bed by column
    bh: new Int32Array(W),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a value along a knob from -4096..4096, in 10 spans
function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

const GAPS = [0, 30, 80, 150, 220, 300, 480, 760, 1250, 2000, 3000]; // bottom gap, 256ths of an LED, by Spacing
const MOIST = [0, 0, 0, 0, 200, 700, 1400, 2200, 3000, 3600, 4096]; // a new log's water, by Damp
const POPS = [90, 70, 52, 38, 26, 18, 12, 8, 5, 3, 2]; // sparks popping, by Damp
const BUOY = [5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16]; // flame lift a step, by Draught
const DECAY = [6, 7, 7, 8, 9, 10, 11, 12, 13, 14, 16]; // flame cooling a step in 256ths, by Draught
const EMIT = [4000, 4500, 5000, 5500, 6200, 6800, 7500, 8200, 8900, 9600, 10300]; // flame particles, by Draught
const BURN = [5, 5, 6, 7, 8, 10, 11, 13, 14, 16, 18];
const DRY = [6800, 6200, 5600, 5000, 4500, 4096, 3500, 2900, 2300, 1800, 1400]; // flame from wood this dry, in 4096ths, by Damp // how fast a log burns, by Draught
const BEDT = [1500, 1700, 1900, 2100, 2300, 2500, 2700, 2900, 3100, 3300, 3500]; // the bed's heat, by Draught

const LOGS = [3, 4, 5, 6, 8]; // logs kept, by Logs
const LOGF = [4096, 4096, 4096, 3500, 2800]; // flame from each gap, by Logs, so a big pile costs no more than it shows
const countOf = (st) => LOGS[Math.min(4, st.k2 >> 11)];

function slots(st) {
  const gap = lerpK(GAPS, st.k1);
  const pitch = 17 * 256 + gap;
  const nb = 3 * 17 * 256 + 2 * gap <= 60 * 256 ? 3 : 2;
  return { nb, pitch };
}

function addLog(st, x, y, r16, t, m) {
  for (let i = 0; i < ND; i++)
    if (st.da[i] === 0) {
      st.da[i] = 1;
      st.dx[i] = x;
      st.dy[i] = y;
      st.dpx[i] = x;
      st.dpy[i] = y;
      st.dr[i] = r16;
      st.dt[i] = t;
      st.dm[i] = m;
      st.dc[i] = 0;
      st.dl[i] = 0;
      st.dsd[i] = next(st) >>> 8;
      return i;
    }
  return -1;
}

function burst(st, x, y, n, up) {
  for (let k = 0; k < n && st.sn < NS; k++) {
    const j = st.sn++;
    st.sx[j] = x + between(st, -512, 512);
    st.sy[j] = y + between(st, -256, 256);
    st.svx[j] = between(st, -100, 100);
    st.svy[j] = -between(st, up >> 1, up);
    st.sl[j] = between(st, 60, 170);
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.n = countOf(st);
  const { nb, pitch } = slots(st);
  const m = lerpK(MOIST, st.k3);
  for (let k = 0; k < nb; k++) {
    const r16 = between(st, 2000, 2400) << 8;
    const x = st.lay + (((2 * k - nb + 1) * pitch) >> 1);
    addLog(st, x, GY - (r16 >> 8), r16, 3000, 0);
  }
  for (let k = nb; k < st.n; k++) {
    const r16 = between(st, 1900, 2400) << 8;
    const i = addLog(st, st.lay + between(st, -2000, 2000), GY - 5000 - (k - nb) * 4200, r16, 2600, m >> 2);
    if (i >= 0) st.dc[i] = 200 << 8;
  }
  for (let s = 0; s < PRESTEPS; s++) step(st);
}

// -------- the logs --------

function physics(st) {
  const { nb, pitch } = slots(st);
  for (let i = 0; i < ND; i++) {
    if (st.da[i] === 2) {
      st.dy[i] -= 160;
      st.dpy[i] = st.dy[i];
      if (st.dy[i] < -6000) st.da[i] = 0;
      continue;
    }
    if (st.da[i] !== 1) continue;
    const vx = ((st.dx[i] - st.dpx[i]) * 250) >> 8;
    const vy = ((st.dy[i] - st.dpy[i]) * 250) >> 8;
    st.dpx[i] = st.dx[i];
    st.dpy[i] = st.dy[i];
    st.dx[i] += vx;
    st.dy[i] += vy + 6;
  }
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < ND; i++) {
      if (st.da[i] !== 1) continue;
      const r = st.dr[i] >> 8;
      if (st.dy[i] + r >= GY) {
        st.dy[i] = GY - r;
        // resting on the bed: friction, and the rake toward the nearest slot
        st.dpx[i] = st.dx[i] - ((st.dx[i] - st.dpx[i]) >> 1);
        let best = 0;
        let bd = 1 << 30;
        for (let k = 0; k < nb; k++) {
          const sx = st.lay + (((2 * k - nb + 1) * pitch) >> 1);
          const d = Math.abs(sx - st.dx[i]);
          if (d < bd) {
            bd = d;
            best = sx;
          }
        }
        st.dx[i] += (best - st.dx[i]) >> 6;
      }
      if (st.dx[i] - r < 256) st.dx[i] = 256 + r;
      if (st.dx[i] + r > 63 * 256) st.dx[i] = 63 * 256 - r;
    }
    for (let a = 0; a < ND; a++) {
      if (st.da[a] !== 1) continue;
      const ra = st.dr[a] >> 8;
      for (let b = a + 1; b < ND; b++) {
        if (st.da[b] !== 1) continue;
        const rs = ra + (st.dr[b] >> 8);
        const ex = st.dx[b] - st.dx[a];
        const ey = st.dy[b] - st.dy[a];
        if (ex >= rs || ex <= -rs || ey >= rs || ey <= -rs) continue;
        const d2 = ex * ex + ey * ey;
        if (d2 >= rs * rs) continue;
        const d = Math.max(1, isqrt(d2));
        const o = rs - d;
        const mx = ((ex * o) / (2 * d)) | 0;
        const my = ((ey * o) / (2 * d)) | 0;
        st.dx[a] -= mx;
        st.dy[a] -= my;
        st.dx[b] += mx;
        st.dy[b] += my;
      }
    }
  }
}

// -------- the flame --------

function emit(st, x, y, tx, ty, nx, ny, g, s, kind) {
  const rate = kind === 0 ? (((lerpK(EMIT, st.k4) * lerpK(DRY, st.k3)) >> 12) * LOGF[Math.min(4, st.k2 >> 11)]) >> 12 : 2000;
  let cnt = (((s * rate) >> 12) + rndInt(st, 4096)) >> 12;
  const w = Math.max(256, g);
  while (cnt-- > 0 && st.pn < NP) {
    const j = st.pn++;
    const o = 256 + ((g * 3) >> 3) + rndInt(st, 512);
    const c = rndInt(st, w) - (w >> 1);
    st.px[j] = x + ((tx * o + nx * c) >> 8);
    st.py[j] = y + ((ty * o + ny * c) >> 8);
    st.pvx[j] = ((tx * 48) >> 8) + between(st, -24, 24);
    st.pvy[j] = ((ty * 48) >> 8) - 40;
    st.ph[j] = kind === 0 ? 1800 + (s >> 1) + rndInt(st, 600) : s;
    st.pa[j] = 0;
    st.pk[j] = kind;
    st.pp[j] = next(st) >>> 12;
  }
}

function step(st) {
  st.steps++;
  const steps = st.steps;
  st.lay = 32 * 256 + ((sinT(steps * 53 + 123456) * 3 + sinT(steps * 23 + 456789) * 2) >> 6);
  // keep the fire fed: a log laid on top a few seconds after one burns through
  let alive = 0;
  let top = -1;
  for (let i = 0; i < ND; i++)
    if (st.da[i] === 1) {
      alive++;
      if (top < 0 || st.dy[i] < st.dy[top]) top = i;
    }
  if (alive > st.n && top >= 0) {
    st.da[top] = 2;
    alive--;
  }
  if (alive >= st.n) st.full = 1;
  else {
    if (st.full) {
      st.full = 0;
      st.refuel = between(st, 120, 360);
    }
    if (st.refuel > 0) st.refuel--;
    else {
      let cx = 0;
      let c = 0;
      for (let i = 0; i < ND; i++)
        if (st.da[i] === 1) {
          cx += st.dx[i];
          c++;
        }
      cx = c ? (cx / c) | 0 : st.lay;
      const r16 = between(st, 1900, 2400) << 8;
      const r = r16 >> 8;
      let x = cx + between(st, -3000, 3000);
      if (x < r + 256) x = r + 256;
      if (x > 63 * 256 - r) x = 63 * 256 - r;
      const i = addLog(st, x, -r - 512, r16, 500, lerpK(MOIST, st.k3));
      if (i >= 0) st.dl[i] = 1;
      st.refuel = between(st, 30, 60);
    }
  }

  physics(st);

  // the bed breathes a quarter either way over two minutes
  const bedT = (lerpK(BEDT, st.k4) * (256 + (sinT(steps * 131 + 700000) >> 8))) >> 8;
  st.bed += (bedT - st.bed) >> 9;
  const burn = lerpK(BURN, st.k4);
  const pops = lerpK(POPS, st.k3);
  const wetK = st.k3 > 0 ? st.k3 : 0;
  st.top = GY;
  for (let i = 0; i < ND; i++) {
    if (st.da[i] !== 1) continue;
    const r = st.dr[i] >> 8;
    if (st.dy[i] - r < st.top) st.top = st.dy[i] - r;
    // a falling log that lands
    if (st.dl[i] && st.dy[i] - st.dpy[i] < 40 && st.dy[i] > 0) {
      st.dl[i] = 0;
      burst(st, st.dx[i], st.dy[i] + r, 10, 300);
    }
    // the bed heats what rests on it, and flames at each side of it as far as air gets in there
    if (st.dy[i] + r >= GY - 128) {
      st.dt[i] += (st.bed * 52) >> 12;
      const s = (120 * Math.max(0, Math.min(st.dt[i], st.bed + 600) - 1800)) >> 8;
      if (s > 0) {
        let al = 256;
        let ar = 256;
        for (let k = 0; k < ND; k++) {
          if (k === i || st.da[k] !== 1) continue;
          const rk = st.dr[k] >> 8;
          if (st.dy[k] + rk < GY - 128) continue;
          const ex = st.dx[k] - st.dx[i];
          const g = (ex < 0 ? -ex : ex) - r - rk;
          if (g >= 2560) continue;
          const e = FE[Math.max(0, g) >> 5];
          if (ex < 0) al = Math.min(al, e);
          else ar = Math.min(ar, e);
        }
        emit(st, st.dx[i] - ((r * 13) >> 4), GY - 300, 0, -256, 256, 0, 400, (s * al) >> 8, 0);
        emit(st, st.dx[i] + ((r * 13) >> 4), GY - 300, 0, -256, 256, 0, 400, (s * ar) >> 8, 0);
        // choked: what cannot flame smokes
        if (al < 128 && rndInt(st, 4096) < 200) emit(st, st.dx[i] - r, GY - 600, 0, -256, 256, 0, 0, 1100, 1);
      }
    }
  }
  // every pair of facing logs; the air the bottom gaps let into the pile feeds the wedges between logs that touch
  const air = FE[Math.min(80, lerpK(GAPS, st.k1) >> 5)];
  st.choke = Math.max(0, 176 - air);
  for (let a = 0; a < ND; a++) {
    if (st.da[a] !== 1) continue;
    const ra = st.dr[a] >> 8;
    for (let b = a + 1; b < ND; b++) {
      if (st.da[b] !== 1) continue;
      const rb = st.dr[b] >> 8;
      const ex = st.dx[b] - st.dx[a];
      const ey = st.dy[b] - st.dy[a];
      const lim = ra + rb + 2560;
      if (ex >= lim || ex <= -lim || ey >= lim || ey <= -lim) continue;
      const d = Math.max(1, isqrt(ex * ex + ey * ey));
      const g = d - ra - rb;
      if (g >= 2560) continue;
      const gi = Math.max(0, g) >> 5;
      const f = FG[gi];
      const ta = st.dt[a];
      const tb = st.dt[b];
      st.dt[a] += (f * tb) >> 14;
      st.dt[b] += (f * ta) >> 14;
      // two logs resting on each other flame in the wedge either side of where they touch
      const s = ((g <= 0 ? (150 * (40 + air)) >> 8 : (f * FE[gi]) >> 8) * Math.max(0, Math.min(ta, tb) - 1800)) >> 8;
      if (s <= 0) continue;
      // a choked pile smokes from its wedges
      if (g <= 0 && air < 160 && rndInt(st, 4096) < (160 - air) * 6) emit(st, st.dx[a] + ((ex * ra) / d | 0), st.dy[a] + ((ey * ra) / d | 0), 0, -256, 256, 0, 0, 1600, 1);
      const nx = ((ex * 256) / d) | 0;
      const ny = ((ey * 256) / d) | 0;
      const gx = st.dx[a] + (((ra + (Math.max(0, g) >> 1)) * nx) >> 8);
      const gy = st.dy[a] + (((ra + (Math.max(0, g) >> 1)) * ny) >> 8);
      let tx = -ny;
      let ty = nx;
      if (ty > 0) {
        tx = -tx;
        ty = -ty;
      }
      if (ty < -180) emit(st, gx, gy, tx, ty, nx, ny, Math.max(0, g), s, 0);
      else {
        // logs one above the other: the gap opens to both sides
        emit(st, gx, gy, tx, ty, nx, ny, Math.max(0, g), s >> 1, 0);
        emit(st, gx, gy, -tx, -ty, nx, ny, Math.max(0, g), s >> 1, 0);
      }
    }
  }
  for (let i = 0; i < ND; i++) {
    if (st.da[i] !== 1) continue;
    const r = st.dr[i] >> 8;
    let t = st.dt[i];
    t -= t >> 6;
    // water boils off before the wood can pass the boil
    if (st.dm[i] > 0) {
      if (t > 1500) {
        st.dm[i] -= (t - 1500) >> 2;
        t = 1500;
      }
      if (st.dm[i] < 0) st.dm[i] = 0;
      if (t > 1100 && rndInt(st, 4096) < st.dm[i] >> 2) emit(st, st.dx[i] + between(st, -r >> 1, r >> 1), st.dy[i] + between(st, -r >> 1, r >> 2), 0, -256, 256, 0, 0, 1400, 2);
    }
    if (t > 4096) t = 4096;
    st.dt[i] = t;
    if (t > 1200 && t < 2600 && rndInt(st, 4096) < 300) emit(st, st.dx[i] + between(st, -r >> 1, r >> 1), st.dy[i] - r, 0, -256, 256, 0, 0, 900, 1);
    if (t > 2000) {
      st.dr[i] -= ((t - 2000) * burn) >> 8;
      if (st.dc[i] >> 8 < Math.min(r - 400, 640)) st.dc[i] += ((t - 2000) * burn) >> 6; // a char coat that eats inward as fast as it burns off
      if (rndInt(st, 65536) < ((t - 2000) * pops) >> 6) burst(st, st.dx[i] + between(st, -r >> 1, r >> 1), st.dy[i] - (r >> 1), between(st, 2, 6), 360);
      // green wood keeps boiling sap out of its ends
      if (wetK && rndInt(st, 4096) < wetK >> 2) emit(st, st.dx[i] + between(st, -r >> 1, r >> 1), st.dy[i] + between(st, -r >> 1, r >> 1), 0, -256, 256, 0, 0, 1200 + (wetK >> 2), 2);
    }
    // a log that has burned through drops into the bed
    if (st.dr[i] < 900 << 8) {
      st.da[i] = 0;
      burst(st, st.dx[i], st.dy[i], 34, 420);
      st.bed += 500;
      const c = st.dx[i] >> 8;
      for (let x = Math.max(0, c - 8); x < Math.min(W, c + 9); x++) st.bh[x] += 1600;
    }
  }

  // the particles
  const buoy = lerpK(BUOY, st.k4);
  // a slow draught across the hearth that leans the flames, never the same twice
  const wind = (sinT(steps * 97) * 3 + sinT(steps * 41 + 300000) * 2) >> 14;
  const dec = 256 - lerpK(DECAY, st.k4);
  const cx = st.lay + (sinT(steps * 2600) >> 5);
  const pile = st.top;
  const soot = st.k4 < 0 ? -st.k4 >> 2 : 0;
  let na = 0;
  for (let i = 0; i < ND; i++)
    if (st.da[i] === 1) {
      AX[na] = st.dx[i];
      AY[na] = st.dy[i];
      AR[na] = (st.dr[i] >> 8) + 64;
      na++;
    }
  for (let j = 0; j < st.pn; ) {
    const kind = st.pk[j];
    let x = st.px[j];
    let y = st.py[j];
    let vx = st.pvx[j];
    let vy = st.pvy[j];
    const a = st.pa[j] < 255 ? st.pa[j] + 1 : 255;
    st.pa[j] = a;
    const p = st.pp[j];
    if (kind === 0) {
      vy -= buoy;
      const tw = a < 32 ? a * 8 : 256; // a flame is smooth at its root and flickers toward its tip
      vx += (((sinT(y * 3 + steps * 9000 + p) * 3 + sinT(y * 7 - steps * 23000 + (p << 1)) * 2) >> 13) * tw) >> 8;
      if (y < pile - 1024) vx += ((cx - x) * 5) >> 12;
      vx += wind;
      vx = (vx * 232) >> 8;
      vy = (vy * 246) >> 8;
    } else {
      vy -= 1;
      vx += ((sinT(y * 2 + steps * 5000 + p) * 3) >> 14) + (wind >> 1);
      vx = (vx * 240) >> 8;
      vy = (vy * 250) >> 8;
    }
    x += vx;
    y += vy;
    if (kind === 0 && y > pile - 64) {
      for (let q = 0; q < na; q++) {
        const r = AR[q];
        const ex = x - AX[q];
        const ey = y - AY[q];
        if (ex >= r || ex <= -r || ey >= r || ey <= -r) continue;
        const d2 = ex * ex + ey * ey;
        if (d2 >= r * r) continue;
        const d = Math.max(1, isqrt(d2));
        x = AX[q] + (((ex * r) / d) | 0);
        y = AY[q] + (((ey * r) / d) | 0);
        vx = (vx * 200) >> 8;
      }
    }
    let h = st.ph[j];
    h = kind === 0 ? (h * dec) >> 8 : (h * 252) >> 8;
    // a starved flame leaves soot
    if (kind === 0 && h < 280 && soot && rndInt(st, 4096) < soot) {
      st.pk[j] = 1;
      h = 800;
      vy >>= 1;
    }
    if (h < (st.pk[j] === 0 ? 280 : 60) || y < -2048 || x < -1024 || x > 65 * 256) {
      const last = --st.pn;
      st.px[j] = st.px[last];
      st.py[j] = st.py[last];
      st.pvx[j] = st.pvx[last];
      st.pvy[j] = st.pvy[last];
      st.ph[j] = st.ph[last];
      st.pa[j] = st.pa[last];
      st.pk[j] = st.pk[last];
      st.pp[j] = st.pp[last];
      continue;
    }
    st.px[j] = x;
    st.py[j] = y;
    st.pvx[j] = vx;
    st.pvy[j] = vy;
    st.ph[j] = h;
    j++;
  }

  // the sparks
  for (let j = 0; j < st.sn; ) {
    let l = st.sl[j] - 1;
    let vx = st.svx[j] + ((sinT(st.sy[j] * 5 + steps * 7000 + j * 40000) * 3) >> 13);
    let vy = st.svy[j] + (l > 90 ? -3 : 1);
    vx = (vx * 248) >> 8;
    vy = (vy * 250) >> 8;
    const x = st.sx[j] + vx;
    const y = st.sy[j] + vy;
    if (l <= 0 || y < -512 || y > GY || x < -512 || x > 64 * 256 + 512) {
      const last = --st.sn;
      st.sx[j] = st.sx[last];
      st.sy[j] = st.sy[last];
      st.svx[j] = st.svx[last];
      st.svy[j] = st.svy[last];
      st.sl[j] = st.sl[last];
      continue;
    }
    st.sx[j] = x;
    st.sy[j] = y;
    st.svx[j] = vx;
    st.svy[j] = vy;
    st.sl[j] = l;
    j++;
  }

  // the bed by column follows the bed and the logs on it
  if ((steps & 3) === 0) {
    for (let x = 0; x < W; x++) {
      let tg = st.bed >> 1; // away from the logs the bed dies down toward ash
      for (let i = 0; i < ND; i++) {
        if (st.da[i] !== 1) continue;
        const r = st.dr[i] >> 8;
        if (st.dy[i] + r < GY - 256) continue;
        const d = Math.abs(x * 256 + 128 - st.dx[i]);
        if (d < r + 1024) tg += (((st.dt[i] >> 2) * (r + 1024 - d)) / (r + 1024)) | 0;
      }
      st.bh[x] += (tg - st.bh[x]) >> 4;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  st.n = countOf(st);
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

// -------- drawing --------

function firePalette(st) {
  if (st.fk4 === st.k4) return;
  st.fk4 = st.k4;
  const k = st.k4;
  const lo = k < 0 ? FIRE_LO : FIRE_MID;
  const hi = k < 0 ? FIRE_MID : FIRE_HI;
  const f = k < 0 ? (k + 4096) >> 4 : k >> 4; // 0..256
  for (let i = 0; i < 768; i++) FIRE[i] = lo[i] + (((hi[i] - lo[i]) * f) >> 8);
}

function stampK(buf, x, y, c, v) {
  const xs = x - 128;
  const ys = y - 128;
  const X0 = xs >> 8;
  const Y0 = ys >> 8;
  const base = ((c * 4 + ((ys & 255) >> 6)) * 4 + ((xs & 255) >> 6)) * 96 + 43;
  const k0 = Math.max(KK0[c], -X0);
  const k1 = Math.min(KK1[c], W - 1 - X0);
  const j0 = Math.max(KJ0[c], -Y0);
  const j1 = Math.min(KJ1[c], H - 1 - Y0);
  for (let j = j0; j <= j1; j++) {
    const row = base + j * 8;
    ROWH[Y0 + j] = 1;
    let o = (Y0 + j) * W + X0;
    for (let k = k0; k <= k1; k++) {
      const w = KT[row + k];
      if (w) {
        const add = buf[o + k] + ((v * w) >> 10);
        buf[o + k] = add > 65535 ? 65535 : add;
      }
    }
  }
}

// a puff into the quarter-size smoke, shared by the four cells round it
function puff(x, y, v) {
  const fx = x - 512;
  const fy = y - 512;
  const bx = fx >> 10;
  const by = fy >> 10;
  const wx = (fx >> 2) & 255;
  const wy = (fy >> 2) & 255;
  for (let k = 0; k < 4; k++) {
    const cx = bx + (k & 1);
    const cy = by + (k >> 1);
    if (cx < 0 || cx >= BW || cy < 0 || cy >= BH) continue;
    const w = ((k & 1 ? wx : 256 - wx) * (k >> 1 ? wy : 256 - wy)) >> 8;
    SMQ[cy * BW + cx] += (v * w) >> 8;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) return;
  firePalette(st);
  HEAT.fill(0);
  ROWH.fill(0);
  const blueOn = st.k4 > 0 ? st.k4 >> 4 : 0; // 0..256
  if (blueOn) BLU.fill(0);
  let smoky = 0;
  let hi = GY;
  for (let j = 0; j < st.pn; j++) {
    if (st.pk[j] !== 0) smoky = 1;
    if (st.py[j] < hi) hi = st.py[j];
  }
  const from = Math.max(0, (hi - (smoky ? 4096 : 1024)) >> 8) * W; // nothing reaches above this
  if (smoky) SMQ.fill(0);
  for (let j = 0; j < st.pn; j++) {
    const a = st.pa[j];
    if (st.pk[j] === 0) {
      if (a < 32) stampK(HEAT, st.px[j], st.py[j], a < 12 ? 0 : 1, st.ph[j] << 2);
      else {
        // an older flame is drawn along the way it came this frame, so a tongue's tip runs on instead of beading
        const c = a < 52 ? 2 : 3;
        stampK(HEAT, st.px[j], st.py[j], c, (st.ph[j] * 5) >> 1);
        stampK(HEAT, st.px[j] - st.pvx[j] * 2, st.py[j] - st.pvy[j] * 2, c, (st.ph[j] * 5) >> 1);
      }
      if (blueOn && a < 8) stampK(BLU, st.px[j], st.py[j], 0, (st.ph[j] * blueOn) >> 8);
    } else puff(st.px[j], st.py[j], st.ph[j] << 2);
  }
  if (smoky) blurQ(SMQ);
  // the blurred heat: quarter size, two passes of 1 2 1
  for (let by = 0; by < BH; by++)
    for (let bx = 0; bx < BW; bx++) {
      let s = 0;
      for (let yy = 0; yy < 4; yy++) {
        const o = (by * 4 + yy) * W + bx * 4;
        s += HEAT[o] + HEAT[o + 1] + HEAT[o + 2] + HEAT[o + 3];
      }
      BLM[by * BW + bx] = s >> 4;
    }
  blurQ(BLM);
  // the dark, and the bed
  const steps = st.steps;
  FB.fill(0, 0, GROUND * W * 3);
  for (let y = GROUND; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = (y - GROUND) * 64 + x;
      const breathe = 200 + (sinT(x * 22000 - steps * 5200 + y * 9000) >> 8); // 136..264
      const heat = (st.bh[x] * breathe) >> 8;
      const c = BEDC[t];
      const l = BEDL[t];
      let e = ((heat >> 4) * (36 + ((c * 220) >> 8))) >> 8; // 0..~255, the seams between lumps glow
      e = (e * (256 - (y - GROUND) * 10)) >> 8;
      if (e > 255) e = 255;
      const ash = (((l * 40) >> 8) * (256 - Math.min(256, heat >> 4))) >> 8;
      const r = EMB[e * 3] + ash;
      const g = EMB[e * 3 + 1] + ash;
      const b = EMB[e * 3 + 2] + ((ash * 15) >> 4);
      FB[i * 3] = r > 255 ? 255 : r;
      FB[i * 3 + 1] = g > 255 ? 255 : g;
      FB[i * 3 + 2] = b > 255 ? 255 : b;
    }
  // the logs, end-on
  for (let k = 0; k < ND; k++) {
    if (st.da[k] === 0) continue;
    const R = st.dr[k] >> 8;
    const cxq = st.dx[k];
    const cyq = st.dy[k];
    const cxi = (cxq + 128) >> 8;
    const cyi = (cyq + 128) >> 8;
    const R2 = (R * R) >> 8;
    const r16 = R >> 4;
    const ch16 = st.dc[k] >> 12; // char depth, 16ths
    const t = st.dt[k];
    const glow = t > 1600 ? Math.min(256, (t - 1600) >> 3) : 0;
    const sd = st.dsd[k];
    const ox = sd & 31;
    const oy = (sd >> 5) & 31;
    const ro = (sd >> 10) & 63;
    const wood = ((sd >> 16) & 7) * 3; // each log its own tree
    const wet = st.dm[k];
    const x0 = Math.max(0, (cxq - R) >> 8);
    const x1 = Math.min(W - 1, (cxq + R) >> 8);
    const y0 = Math.max(0, (cyq - R) >> 8);
    const y1 = Math.min(H - 1, (cyq + R) >> 8);
    for (let y = y0; y <= y1; y++) {
      const ey = y * 256 + 128 - cyq;
      const ey2 = (ey * ey) >> 8;
      if (ey2 >= R2) continue;
      const iy = y - cyi;
      for (let x = x0; x <= x1; x++) {
        const ex = x * 256 + 128 - cxq;
        const d2 = ey2 + ((ex * ex) >> 8);
        if (d2 >= R2) continue;
        const i = y * W + x;
        // coverage at the rim, by how far inside in 256ths of an LED
        const inside = (((R2 - d2) << 7) / Math.max(1, R >> 1)) | 0;
        const cov = inside > 256 ? 256 : inside;
        const ix = x - cxi;
        const dd = ix >= -24 && ix <= 24 && iy >= -24 && iy <= 24 ? DT[(iy + 24) * 49 + ix + 24] : r16;
        const rim = r16 - dd; // sixteenths of an LED in from the rim
        const gl = atQ(BLM, x, y);
        const lit = 140 + Math.min(116, gl >> 3);
        let r;
        let g;
        let b;
        if (rim < ch16) {
          // char, crazed, its cracks glowing by the log's heat; the very rim glows most
          const cr = CRACK[((y + oy) & 31) * 32 + ((x + ox) & 31)];
          // the char glows where flame or bed is on it, and goes dark where nothing faces it
          // a choked pile glows from inside
          const near = Math.min(256, 40 + (gl >> 3) + (y >= GROUND - 3 ? 120 : 0) + st.choke);
          let e = (((cr * glow) >> 8) * (96 + (near >> 1) + (near >> 2))) >> 8;
          // the rim glows hardest, in pieces where the cracks reach it
          if (rim < 24) e = Math.max(e, (((((glow * (24 - rim) * 11) >> 8) * near) >> 8) * (48 + ((cr * 208) >> 8))) >> 8);
          if (e > 255) e = 255;
          r = 14 + EMB[e * 3];
          g = 11 + EMB[e * 3 + 1];
          b = 10 + EMB[e * 3 + 2];
        } else {
          // end grain: rings, pith, two drying checks, scorched near the char
          const tone = RINGS[(dd * 2 + ro * 4) & 255];
          let wr = (WOOD[wood] * tone) >> 8;
          let wg = (WOOD[wood + 1] * tone) >> 8;
          let wb = (WOOD[wood + 2] * tone) >> 8;
          if (dd < 12) {
            wr = 110;
            wg = 70;
            wb = 40;
          }
          const sc = rim - ch16;
          if (sc < 24) {
            const f = 90 + sc * 7;
            wr = (wr * f) >> 8;
            wg = (wg * (f - 20)) >> 8;
            wb = (wb * (f - 30)) >> 8;
          }
          r = (wr * lit) >> 8;
          g = (wg * lit) >> 8;
          b = (wb * lit) >> 8;
          // green wood froths and hisses at its end, near the char
          const froth = (wet >> 5) + (st.k3 > 0 ? st.k3 >> 6 : 0);
          if (froth > 0 && t > 1100 && sc < 40) {
            const h = Math.imul(x * 73 + y * 151 + ((steps >> 2) & 65535) * 57 + k * 31, -1640531535) >>> 24;
            if (h < froth) {
              r += 120;
              g += 120;
              b += 116;
            }
          }
        }
        const o = i * 3;
        if (cov < 256) {
          r = FB[o] + (((r - FB[o]) * cov) >> 8);
          g = FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8);
          b = FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8);
        }
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // the flame, its blue roots, the smoke lit by it
  // the flame alone, most of the time
  if (!blueOn && !smoky)
    for (let i = from; i < N; i++) {
      if ((i & 63) === 0 && !ROWH[i >> 6]) {
        i += 63; // nothing was stamped on this row
        continue;
      }
      const h = HEAT[i];
      if (h <= 240) continue;
      const e = (h - 240) >> 4 > 255 ? 255 : (h - 240) >> 4;
      const o = i * 3;
      const r = FB[o] + FIRE[e * 3];
      const g = FB[o + 1] + FIRE[e * 3 + 1];
      const b = FB[o + 2] + FIRE[e * 3 + 2];
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  else {
    let smRow = false; // a row whose smoke is all under 8 adds none
    for (let i = from; i < N; i++) {
      const x = i & 63;
      if (x === 0) {
        if (smoky) {
          smRow = rowQ(SMQ, i >> 6, SR) >= 8;
          if (smRow) rowQ(BLM, i >> 6, BR);
        }
        if (!smRow && !ROWH[i >> 6]) {
          i += 63; // no flame, root or smoke on this row
          continue;
        }
      }
      const h = HEAT[i];
      const bl = blueOn ? BLU[i] : 0;
      const sm = smRow ? atRow(SR, x) >> 3 : 0;
      if (h <= 240 && !bl && !sm) continue;
      const o = i * 3;
      let r = FB[o];
      let g = FB[o + 1];
      let b = FB[o + 2];
      if (h > 240) {
        const e = (h - 240) >> 4 > 255 ? 255 : (h - 240) >> 4;
        r += FIRE[e * 3];
        g += FIRE[e * 3 + 1];
        b += FIRE[e * 3 + 2];
      }
      if (bl) {
        const e = bl >> 4 > 160 ? 160 : bl >> 4;
        r += e >> 3;
        g += (e * 3) >> 3;
        b += e;
      }
      if (sm) {
        const e = sm > 120 ? 120 : sm;
        const w = 80 + Math.min(176, atRow(BR, x) >> 4);
        r += (e * w) >> 8;
        g += (e * ((w * 15) >> 4)) >> 8;
        b += (e * ((w * 14) >> 4)) >> 8;
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  // the sparks, each over two LEDs, with a fainter tail
  for (let j = 0; j < st.sn; j++) {
    const l = st.sl[j];
    let cr;
    let cg;
    let cb;
    if (l > 110) {
      cr = 255;
      cg = 226;
      cb = 140;
    } else if (l > 50) {
      cr = 255;
      cg = 120 + (l - 50) * 1;
      cb = 30;
    } else {
      cr = 90 + l * 3;
      cg = 20 + l;
      cb = 0;
    }
    spark(st.sx[j], st.sy[j], cr, cg, cb, 256);
    spark(st.sx[j] - st.svx[j] * 3, st.sy[j] - st.svy[j] * 3, cr, cg, cb, 96);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}

function spark(x, y, r, g, b, v) {
  const xs = x - 128;
  const ys = y - 128;
  const x0 = xs >> 8;
  const y0 = ys >> 8;
  const fx = xs & 255;
  const fy = ys & 255;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1);
    const yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const w = (((((k & 1) ? fx : 256 - fx) * ((k >> 1) ? fy : 256 - fy)) >> 8) * v) >> 8;
    const o = (yy * W + xx) * 3;
    const nr = FB[o] + ((r * w) >> 8);
    const ng = FB[o + 1] + ((g * w) >> 8);
    const nb = FB[o + 2] + ((b * w) >> 8);
    FB[o] = nr > 255 ? 255 : nr;
    FB[o + 1] = ng > 255 ? 255 : ng;
    FB[o + 2] = nb > 255 ? 255 : nb;
  }
}
