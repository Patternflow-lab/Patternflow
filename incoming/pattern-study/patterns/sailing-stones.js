// ===== Patternflow pattern =====
// Title:   Sailing Stones
// Family:  sailingstones
// Idea:    A night of rain floods a flat clay lakebed and freezes, the morning sun breaks the ice into panels, and a light wind pushes each panel with every stone it holds, so the stones in one panel slide in lockstep and plough the soft mud into grooves that run side by side and bend together, one panel's stones drawing the same curve over and over while its neighbour draws another.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 640; the sliding rocks of Racetrack Playa moved by wind-driven ice panels (Norris et al., 2014)
// Round:   640
// ===============================
// @matrix 64x128
// @knobs Floe=-1..1, Stones=0..4, Veer=-1..1, Mud=-1..1
//
// Knob 1: Floe. How big the panels are when the ice breaks. At -1 it shatters into about twenty
// small floes that each carry a stone or two on its own heading and leave the big stones behind;
// at 1 it splits into two sheets, and every stone on a sheet, boulders too, draws the same groove
// beside the others.
// Knob 2: Stones. How many stones lie on the lakebed: 10, 16, 24, 34 or 48.
// Knob 3: Veer. How the wind turns while the ice moves. At -1 it holds its line and the grooves
// run dead straight; at 1 it swings to and fro and now and then jumps, and the grooves zigzag,
// hook and double back, all of a panel's grooves together.
// Knob 4: Mud. How soft the clay is. At -1 a dry crust that takes faint scratches and loses them
// to the next flood; at 1 soft mud that takes deep grooves with raised banks and keeps them through
// many floods, so the bed fills with the record of years of sailing.
//
// Between floods the lakebed lies dry and cracked under a low sun that wanders round the sky, with
// cloud shadows passing over. Then rain rings the water as it fills the low ground first, the
// water freezes milky, the ice cracks into panels and the wind takes them for a quarter of a
// minute before the ice melts and the water dries off the high ground first. Most floods reach
// only the low ground, each to its own depth and tilted its own way by the wind, and the stones
// on the dry islands stay where they are. Now and then the ice holds together in one or two great
// sheets whatever the knob says, and every stone on the bed sails the same way. The panel opens on
// the dry bed, halfway to the next flood.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const CW = 32, CH = 64, NC = CW * CH; // the ice is cut on cells of 2 by 2 LEDs
const NP = 24; // panel slots
const NST = 48; // stone slots
const NSEED = 96; // the cracked plates of the dry clay
const COUNT = [10, 16, 24, 34, 48];
const DRY = 0, WET = 1, FREEZE = 2, BREAK = 3, DRIFT = 4, MELT = 5;
const PEAK = 12; // the wind's top speed on the ice, Q8 LEDs a tick

const tdiv = (a, b) => Math.trunc(a / b);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const ihash = (v) => {
  let x = v | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];
// a smooth step from 0 to 256 over 256 steps
const SMOOTH = new Int32Array(256);
for (let t = 0; t < 256; t++) SMOOTH[t] = (t * t * (768 - 2 * t)) >> 16;
function newState() {
  return {
    rs: 1,
    init: 0,
    acc: 0,
    tk: 0,
    ph: DRY, pt: 0, plen: 0, // the phase, its tick and its length
    w1: 0, w2: 0, w3: 0, // the weather's slow phases
    cx: 0, cy: 0, // how far the cloud shadows have blown, Q8 LEDs
    wl: 0, il: 0, cr: 0, // water, ice and crack levels, 0 to 256
    wa0: 0, wa: 0, v1: 0, v2: 0, ws: 0, wsh: 0, wjump: 0, // the wind on the ice
    great: 0, events: 0, wmax: 300, // how high this flood comes
    tx: 0, ty: 0, // how the wind tilts this flood's water, per LED across and down
    storm: 70, // how much cloud the storm brings
    np: 0,
    PX: new Int32Array(NP), PY: new Int32Array(NP), // how far each panel has gone, Q8 LEDs
    PS: new Int32Array(NP), PO: new Int32Array(NP), PA: new Int32Array(NP), // speed, heading and area
    IX: new Int32Array(NP), IY: new Int32Array(NP),
    SX: new Int32Array(NST), SY: new Int32Array(NST), SR: new Int32Array(NST), ST: new Int32Array(NST),
    QX: new Int32Array(NST), QY: new Int32Array(NST), // where each stone last ploughed, Q8 before wrapping
    BX: new Int32Array(NST), BY: new Int32Array(NST), SP: new Int32Array(NST),
    hgt: new Int8Array(N), // the mud: grooves below 0, their banks above
    crk: new Uint8Array(N), // the dry clay's plates: tone, and 128 on a crack
    nz: new Uint8Array(N), // low ground and high ground
    lab: new Uint8Array(NC), // which panel each cell of ice went to
    edg: new Uint8Array(NC), // 1 where the cell to its right went to another panel, 2 where the cell below did
    cov: new Uint8Array(N), // which panel covers each LED this frame
    F: new Uint8Array(N * 3),
    lat: new Int32Array(6 * 10), cl: new Int32Array(6), // the cloud lattice and one row of it
    pt8: new Int32Array(NP),
    lr: new Int32Array(488), lg: new Int32Array(488), lb: new Int32Array(488),
    lrw: new Int32Array(488), lgw: new Int32Array(488), lbw: new Int32Array(488),
    wsr: new Int32Array(86), wsg: new Int32Array(86), wsb: new Int32Array(86),
    k1: 0, k2: 512, k3: 0, k4: 15,
  };
}

function rnd(s) {
  let x = s.rs >>> 0;
  x = (x ^ (x << 13)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ (x << 5)) >>> 0;
  s.rs = x;
  return x;
}
const rndi = (s, k) => (((rnd(s) >>> 16) * k) >>> 16);

const count = (s) => COUNT[(s.k2 + 128) >> 8];
// the softness of the mud, 0 firm to 256 soft, already fairly soft where the knob opens
const soft = (s) => {
  const f = 256 - ((s.k4 + 256) >> 1);
  return 256 - ((f * f) >> 8);
};

// the ground: plates of dry clay split by cracks, and a smooth map of low and high ground
function ground(s) {
  const sx = new Int32Array(NSEED), sy = new Int32Array(NSEED);
  for (let i = 0; i < NSEED; i++) {
    sx[i] = rndi(s, W << 4);
    sy[i] = rndi(s, H << 4);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let d1 = 1 << 30, d2 = 1 << 30, b = 0;
      const px = (x << 4) + 8, py = (y << 4) + 8;
      for (let i = 0; i < NSEED; i++) {
        let dx = px - sx[i], dy = py - sy[i];
        if (dx < 0) dx = -dx;
        if (dy < 0) dy = -dy;
        if (dx > W << 3) dx = (W << 4) - dx;
        if (dy > H << 3) dy = (H << 4) - dy;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          b = i;
        } else if (d < d2) d2 = d;
      }
      // the gap between the nearest two, in sixteenths of an LED, against their sum
      const g = tdiv(d2 - d1, isqrt(d1) + isqrt(d2) + 1);
      s.crk[y * W + x] = (ihash(b * 7919 + 17) >>> 27) + (g < 12 ? 128 : 0);
    }
  // low and high ground: two octaves of value noise that wrap round the panel
  const L1 = new Int32Array(8 * 16), L2 = new Int32Array(16 * 32);
  for (let i = 0; i < 8 * 16; i++) L1[i] = rndi(s, 256);
  for (let i = 0; i < 16 * 32; i++) L2[i] = rndi(s, 256);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = vnoise(L1, 8, 16, x, y, 3), b = vnoise(L2, 16, 32, x, y, 2);
      s.nz[y * W + x] = (a * 3 + b) >> 2;
    }
}
// value noise on a wrapping lattice of cw by ch cells of 2^sh LEDs
function vnoise(L, cw, ch, x, y, sh) {
  const m = (1 << sh) - 1;
  const ix = x >> sh, iy = y >> sh;
  const fx = SMOOTH[((x & m) << 8) >> sh], fy = SMOOTH[((y & m) << 8) >> sh];
  const i0 = iy * cw, i1 = ((iy + 1) % ch) * cw, j1 = (ix + 1) % cw;
  const a = L[i0 + ix] + (((L[i0 + j1] - L[i0 + ix]) * fx) >> 8);
  const b = L[i1 + ix] + (((L[i1 + j1] - L[i1 + ix]) * fx) >> 8);
  return a + (((b - a) * fy) >> 8);
}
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

function stones(s) {
  for (let i = 0; i < NST; i++) {
    s.SX[i] = rndi(s, W << 8);
    s.SY[i] = rndi(s, H << 8);
    // most stones are small, a few are boulders
    s.SR[i] = 400 + ((rndi(s, 440) * rndi(s, 256)) >> 8);
    s.ST[i] = rndi(s, 4);
    s.SP[i] = 255;
  }
}

function weather(s) {
  s.w1 = (s.w1 + 9973) & 0x0fffffff;
  s.w2 = (s.w2 + 31337) & 0x0fffffff;
  s.w3 = (s.w3 + 57041) & 0x0fffffff;
  // the cloud shadows drift with the wind on the ice, and slowly otherwise
  const a = s.ph === DRIFT ? s.wa : 2900 + (sn(s.w1 >> 16) >> 5);
  const v = s.ph === DRIFT ? 14 + s.ws : 10;
  s.cx += (cs(a) * v) >> 14;
  s.cy += (sn(a) * v) >> 14;
}

// the ice breaks: seeds spread over the wrapping bed, and every cell goes to the nearest
function breakIce(s) {
  const t = (256 - s.k1) >> 1; // 0 at Floe 1, 256 at -1
  let np = 2 + ((t * t * 18) >> 16);
  if (s.great) np = 1 + rndi(s, 2);
  s.np = np;
  const qx = new Int32Array(NP), qy = new Int32Array(NP), qw = new Int32Array(NP);
  for (let k = 0; k < np; k++) {
    qx[k] = rndi(s, CW << 4);
    qy[k] = rndi(s, CH << 4);
    qw[k] = rndi(s, 1200);
    s.PA[k] = 0;
    s.PX[k] = 0;
    s.PY[k] = 0;
    // one sheet goes with the wind; small floes each go a little their own way
    s.PS[k] = np === 1 ? 256 : 216 + rndi(s, 80);
    s.PO[k] = np === 1 ? 0 : rndi(s, 240) - 120;
  }
  const seed = rnd(s);
  for (let cy = 0; cy < CH; cy++)
    for (let cx = 0; cx < CW; cx++) {
      const c = cy * CW + cx;
      const px = (cx << 4) + 8, py = (cy << 4) + 8;
      let best = 1 << 30, b = 0;
      for (let k = 0; k < np; k++) {
        let dx = px - qx[k], dy = py - qy[k];
        if (dx < 0) dx = -dx;
        if (dy < 0) dy = -dy;
        if (dx > CW << 3) dx = (CW << 4) - dx;
        if (dy > CH << 3) dy = (CH << 4) - dy;
        const d = dx * dx + dy * dy - qw[k] + (ihash(c ^ seed) >>> 25) * 6;
        if (d < best) {
          best = d;
          b = k;
        }
      }
      s.lab[c] = b;
      s.PA[b]++;
    }
  for (let c = 0; c < NC; c++) {
    const cx = c & (CW - 1), cy = c >> 5, k = s.lab[c];
    s.edg[c] = (s.lab[cy * CW + ((cx + 1) & (CW - 1))] !== k ? 1 : 0) | (s.lab[((cy + 1) & (CH - 1)) * CW + cx] !== k ? 2 : 0);
  }
  // each stone joins the panel over it if the panel is big enough to shove it
  for (let i = 0; i < NST; i++) {
    const c = (s.SY[i] >> 9) * CW + (s.SX[i] >> 9);
    const k = s.lab[c];
    const m = (s.SR[i] >> 4) * (s.SR[i] >> 4);
    // a stone on ground the flood did not reach stays where it is
    const sx = s.SX[i] >> 8, sy = s.SY[i] >> 8;
    const dry = s.nz[sy * W + sx] + (((sx - 32) * s.tx + (sy - 64) * s.ty) >> 5) + 8 >= s.wmax;
    s.SP[i] = !dry && (s.great || s.PA[k] * 12 >= m) ? k : 255;
    s.BX[i] = s.SX[i];
    s.BY[i] = s.SY[i];
    s.QX[i] = s.SX[i];
    s.QY[i] = s.SY[i];
  }
}

// the flood softens the grooves; firm clay loses them faster
function soften(s) {
  const hg = s.hgt;
  for (let p = 0; p < N; p++) {
    const h = hg[p];
    if (h > 0) hg[p] = h - 1;
    else if (h < 0) hg[p] = h + 1;
  }
}

// a stone ploughs: a round groove under it and a bank pushed up round its rim
function plough(s, i) {
  const r = s.SR[i];
  const so = soft(s);
  const dep = ((24 + (r >> 4)) * (64 + so)) >> 8; // up to about 70
  const rim = dep >> 2;
  const re = r + 300;
  const x0 = (s.SX[i] - re) >> 8, x1 = (s.SX[i] + re) >> 8;
  const y0 = (s.SY[i] - re) >> 8, y1 = (s.SY[i] + re) >> 8;
  const r2 = (r >> 4) * (r >> 4), e2 = (re >> 4) * (re >> 4);
  const hg = s.hgt;
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - s.SY[i]) >> 4;
    const row = (y & (H - 1)) * W;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - s.SX[i]) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= e2) continue;
      const p = row + (x & (W - 1));
      if (d2 < r2) {
        const g = -dep + tdiv(dep * d2, r2 << 1);
        if (g < hg[p]) hg[p] = g;
      } else if (hg[p] > -6 && hg[p] < rim) hg[p] += (rim - hg[p] + 3) >> 2;
    }
  }
}

function startPhase(s, ph) {
  s.ph = ph;
  s.pt = 0;
  if (ph === DRY) s.plen = 600 + rndi(s, 600);
  else if (ph === WET) {
    s.plen = 300;
    s.events++;
    // one flood in five freezes into great sheets, but none of the four the bed holds when the panel opens
    s.great = rndi(s, 5) === 0 && s.events > 4 ? 1 : 0;
    // the first floods and the great ones cover the whole bed; the rest only the low ground,
    // each to its own depth, and the high ground stays dry as islands
    const fl = rndi(s, 256);
    s.wmax = s.events < 5 || s.great ? 340 : 130 + ((fl * 140) >> 8);
    // the wind piles the water up at one end of the bed, a different end each flood
    s.tx = rndi(s, 49) - 24;
    s.ty = rndi(s, 49) - 24;
    s.storm = 20 + rndi(s, 120);
  } else if (ph === FREEZE) s.plen = 180;
  else if (ph === BREAK) {
    s.plen = 90;
    breakIce(s);
  } else if (ph === DRIFT) {
    s.plen = 720 + rndi(s, 420);
    s.wa0 = rndi(s, 4096);
    s.v1 = rndi(s, 4096);
    s.v2 = rndi(s, 4096);
    s.wsh = 120 + rndi(s, s.plen - 240);
    s.wjump = (rndi(s, 2) ? 1 : -1) * (500 + rndi(s, 600));
  } else s.plen = 420;
}

function tick(s) {
  weather(s);
  s.pt++;
  const ph = s.ph;
  if (ph === DRY) {
    s.wl = 0;
    s.il = 0;
    s.cr = 0;
    if (s.pt >= s.plen) startPhase(s, WET);
  } else if (ph === WET) {
    s.wl = tdiv(s.pt * s.wmax, s.plen);
    // firm clay goes soft and smooth under the water; soft mud keeps its shape
    const so = soft(s);
    const step = 3 + ((so * so * so) >> 19);
    if (s.pt % step === 0) soften(s);
    if (s.pt >= s.plen) startPhase(s, FREEZE);
  } else if (ph === FREEZE) {
    s.il = tdiv(s.pt * 256, s.plen);
    if (s.pt >= s.plen) startPhase(s, BREAK);
  } else if (ph === BREAK) {
    s.cr = tdiv(s.pt * 256, s.plen);
    if (s.pt >= s.plen) startPhase(s, DRIFT);
  } else if (ph === DRIFT) {
    // the wind rises and falls, and swings as Veer allows
    const veer = (s.k3 + 256) >> 1;
    s.v1 = (s.v1 + 9) & 4095;
    s.v2 = (s.v2 + 23) & 4095;
    if (s.pt === s.wsh && veer > 128) s.wa0 += (s.wjump * (veer - 128)) >> 7;
    s.wa = s.wa0 + ((veer * ((sn(s.v1) * 700 + sn(s.v2) * 260) >> 14)) >> 8);
    s.ws = (PEAK * sn(tdiv(s.pt * 2048, s.plen))) >> 14;
    for (let k = 0; k < s.np; k++) {
      const a = s.wa + s.PO[k], v = (s.ws * s.PS[k]) >> 8;
      s.PX[k] += (cs(a) * v) >> 14;
      s.PY[k] += (sn(a) * v) >> 14;
    }
    const n = count(s);
    for (let i = 0; i < n; i++) {
      const k = s.SP[i];
      if (k === 255) continue;
      const ux = s.BX[i] + s.PX[k], uy = s.BY[i] + s.PY[k];
      s.SX[i] = ux & ((W << 8) - 1);
      s.SY[i] = uy & ((H << 8) - 1);
      // it ploughs each time it has gone half an LED
      const ex = ux - s.QX[i], ey = uy - s.QY[i];
      if (ex > 127 || ex < -127 || ey > 127 || ey < -127) {
        s.QX[i] = ux;
        s.QY[i] = uy;
        plough(s, i);
      }
    }
    if (s.pt >= s.plen) startPhase(s, MELT);
  } else {
    // the ice melts, then the water dries off the high ground first
    const h = s.plen >> 1;
    if (s.pt < h) s.il = 256 - tdiv(s.pt * 256, h);
    else {
      s.il = 0;
      s.wl = s.wmax - tdiv((s.pt - h) * s.wmax, s.plen - h);
    }
    if (s.pt >= s.plen) {
      for (let i = 0; i < NST; i++) s.SP[i] = 255;
      s.np = 0;
      startPhase(s, DRY);
    }
  }
  s.tk++;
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
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.w1 = rndi(s, 4096) << 16;
    s.w2 = rndi(s, 4096) << 16;
    s.w3 = rndi(s, 4096) << 16;
    ground(s);
    stones(s);
    s.init = 1;
    // the bed already carries the grooves of four floods, and the panel opens on it dry,
    // halfway to the next flood, each stone at the head of its trail
    startPhase(s, DRY);
    s.plen = 1;
    while (s.events < 4 || s.ph !== DRY || s.pt * 2 < s.plen) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F, hg = s.hgt, crk = s.crk, nz = s.nz, cov = s.cov;
  // the sun, low and wandering round the sky; its colour drifts from pale to gold to rose
  const az = (2560 + ((700 * sn(s.w1 >> 16) + 360 * sn((s.w2 >> 16) + 700)) >> 14)) & ~15; // in steps of 16 to the turn
  const LX = cs(az), LY = sn(az);
  const gold = (sn(s.w2 >> 16) + 16384) >> 7; // 0 to 256
  const rose = (sn((s.w3 >> 16) + 1500) + 16384) >> 8; // 0 to 128
  const SR = 250 + ((5 * gold) >> 8);
  const SG = 230 - ((70 * gold + 40 * rose) >> 8);
  const SB = 205 - ((130 * gold - 10 * rose) >> 8);
  // storms darken the sky over the flood
  let cc = 150 + ((80 * sn(s.w3 >> 16)) >> 14);
  if (s.ph === WET || s.ph === FREEZE) cc -= s.storm;
  // the cloud lattice for this frame, 16 LEDs a cell
  const LAT = s.lat, CL = s.cl;
  const lx0 = s.cx >> 12, ly0 = s.cy >> 12;
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 6; c++) LAT[r * 6 + c] = ihash(((lx0 + c) & 0xffff) * 7349 + ((ly0 + r) & 0xffff) * 104729 + 5) >>> 24;
  const fxc = (s.cx >> 4) & 255;
  // the ice this frame: each panel's cells moved by its offset
  const ice = s.il > 0;
  if (ice && s.ph >= BREAK && s.ph <= MELT && s.np > 0) {
    cov.fill(255);
    for (let k = 0; k < s.np; k++) {
      s.IX[k] = (s.PX[k] + 128) >> 8;
      s.IY[k] = (s.PY[k] + 128) >> 8;
    }
    for (let c = 0; c < NC; c++) {
      const k = s.lab[c];
      const x = ((c & (CW - 1)) * 2 + s.IX[k]) & (W - 1);
      const y = ((c >> 5) * 2 + s.IY[k]) & (H - 1);
      const y2 = (y + 1) & (H - 1), x2 = (x + 1) & (W - 1);
      // the LEDs along a broken edge carry 64 beside their panel
      const e = s.edg[c];
      cov[y * W + x] = k;
      cov[y * W + x2] = e & 1 ? k | 64 : k;
      cov[y2 * W + x] = e & 2 ? k | 64 : k;
      cov[y2 * W + x2] = e ? k | 64 : k;
    }
  } else cov.fill(ice ? 0 : 255);
  const crack = s.ph === BREAK ? s.cr : s.ph >= DRIFT ? 256 : 0;
  // each panel lies at its own slight tilt, so each throws back its own share of the sky
  const PT = s.pt8;
  // new ice is milky with rime; the sun clears it once the ice is moving
  const rime = s.ph === FREEZE || s.ph === BREAK ? 56 : s.ph === DRIFT && s.pt < 448 ? 56 - (s.pt >> 3) : 0;
  for (let k = 0; k < NP; k++) {
    const v = ((ihash(k * 977 + s.events) >>> 26) - 16) * 2 + (s.il >> 4) + rime;
    PT[k] = v < -18 ? -18 : v; // never darker than the water under it
  }
  // the light on dry clay and on water for each brightness
  const LR = s.lr, LG = s.lg, LB = s.lb, LRW = s.lrw, LGW = s.lgw, LBW = s.lbw, WSR = s.wsr, WSG = s.wsg, WSB = s.wsb;
  for (let v = 0; v < 488; v++) {
    LR[v] = (232 * (((SR * v) >> 9) + 58)) >> 8;
    LG[v] = (204 * (((SG * v) >> 9) + 66)) >> 8;
    LB[v] = (172 * (((SB * v) >> 9) + 92)) >> 8;
    LRW[v] = (LR[v] * 112) >> 8;
    LGW[v] = (LG[v] * 112) >> 8;
    LBW[v] = (LB[v] * 112) >> 8;
  }
  const WR = 8 + (SR >> 4), WG = 20 + (SG >> 4), WB = 44 + (SB >> 4);
  for (let v = 0; v < 86; v++) {
    WSR[v] = (((WR * (256 - v * 2)) >> 8) * 19) >> 4;
    WSG[v] = (((WG * (256 - v * 2)) >> 8) * 19) >> 4;
    WSB[v] = (((WB * (256 - v * 2)) >> 8) * 19) >> 4;
  }
  for (let y = 0; y < H; y++) {
    // the cloud lattice column values at this row, then a straight walk along it
    const Y = (y << 8) + s.cy;
    const ry = (Y >> 12) - ly0, fy = SMOOTH[(Y >> 4) & 255];
    for (let c = 0; c < 6; c++) {
      const a = LAT[ry * 6 + c], b = LAT[(ry + 1) * 6 + c];
      CL[c] = a + (((b - a) * fy) >> 8);
    }
    let fx = fxc, j = 0, va = CL[0], ve = CL[1] - va;
    const row = y * W, dn = ((y + 1) & (H - 1)) * W, tyl = ((y - 64) * s.ty) >> 5;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const cloud = va + ((ve * fx) >> 8);
      fx += 16;
      if (fx >= 256) {
        fx -= 256;
        j++;
        va = CL[j];
        ve = CL[j + 1] - va;
      }
      // light: the sun on the slopes of the mud, dimmed under cloud
      const hp = hg[p];
      let sh = -((((hg[row + ((x + 1) & (W - 1))] - hp) * 2) * LX + ((hg[dn + x] - hp) * 2) * LY) >> 12);
      sh = (sh < -115 ? -115 : sh > 115 ? 115 : sh) * 2;
      let shade = cloud - cc;
      shade = shade < 0 ? 0 : shade > 85 ? 85 : shade;
      const sun = ((256 + sh) * (256 - shade * 2)) >> 8;
      // the clay: plates of slightly different tone, darker in the cracks and the grooves
      const cv = crk[p];
      const tone = 216 + (cv & 31) - ((cv & 128) >> 3) + (hp < 0 ? hp : 0);
      // seen through water the plates blur together, and the grooves hold more water and go dark
      let tw = 216 + ((cv & 31) >> 2) + (hp < 0 ? hp * 4 : 0);
      tw = tw < 0 ? 0 : tw;
      const lo = nz[p] + ((((x - 32) * s.tx) >> 5) + tyl), wd = s.wl - lo;
      let r, g, b;
      if (wd > 32) {
        // water lies on the low ground first; it is dark mud with the sky in it, darker where it is deeper
        r = (tw * (LRW[sun] + WSR[shade])) >> 8;
        g = (tw * (LGW[sun] + WSG[shade])) >> 8;
        b = (tw * (LBW[sun] + WSB[shade])) >> 8;
      } else {
        r = (tone * LR[sun]) >> 8;
        g = (tone * LG[sun]) >> 8;
        b = (tone * LB[sun]) >> 8;
        if (wd > 0) {
          const dep = wd << 3;
          r += ((((tw * (LRW[sun] + WSR[shade])) >> 8) - r) * dep) >> 8;
          g += ((((tw * (LGW[sun] + WSG[shade])) >> 8) - g) * dep) >> 8;
          b += ((((tw * (LBW[sun] + WSB[shade])) >> 8) - b) * dep) >> 8;
        }
      }
      // ice: a pale skin over the water, thickest on the low ground, cracked into panels
      const k = cov[p];
      if (ice && k !== 255 && wd > 0 && 255 - lo < s.il + 40) {
        const sp = PT[k & 63] + (lo & 3) * 4;
        r += (18 + sp) >> 1;
        g += (28 + sp) >> 1;
        b += (40 + sp) >> 1;
        // a broken edge catches the light; open water shows dark beside it
        if (crack > 0 && k & 64 && (nz[p] ^ 0x5a) < crack) {
          r += (200 - r) >> 1;
          g += (224 - g) >> 1;
          b += (236 - b) >> 1;
        }
      } else if (ice && k === 255 && wd > 0) {
        r = (r * 150) >> 8;
        g = (g * 160) >> 8;
        b = (b * 176) >> 8;
      }
      const o = p * 3;
      F[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      F[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      F[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
  // rain on the flood: each tick three drops, each a ring that widens for a quarter second
  // where it lands on water; on the dry islands it leaves nothing
  if (s.ph === WET) {
    for (let a = 0; a < 16 && a < s.pt; a++) {
      const fade = 16 - a;
      for (let j = 0; j < 3; j++) {
        const hv = ihash((s.pt - a) * 3 + j + s.events * 7919);
        const cx = (hv & 0x3fff) % (W << 8), cy = (hv >>> 14) % (H << 8);
        const px = cx >> 8, py = cy >> 8;
        const lo = nz[py * W + px] + ((((px - 32) * s.tx) >> 5) + (((py - 64) * s.ty) >> 5));
        if (lo < s.wl) ring(F, cx, cy, a * 40 + 40, fade);
      }
    }
  }
  // the stones last: a long shadow away from the low sun, then the stone lit from it
  const n = count(s);
  for (let i = 0; i < n; i++) {
    const R = s.SR[i];
    const ox = s.SX[i] - ((LX * R) >> 14), oy = s.SY[i] - ((LY * R) >> 14);
    disc(F, ox, oy, R, -1, 0, 0, 0);
    disc(F, ox - ((LX * R) >> 14), oy - ((LY * R) >> 14), R, -1, 0, 0, 0);
  }
  for (let i = 0; i < n; i++) disc(F, s.SX[i], s.SY[i], s.SR[i], s.ST[i], LX, LY, 1);
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}

function ring(F, cx, cy, R, fade) {
  let x0 = (cx - R - 128) >> 8, x1 = (cx + R + 128) >> 8, y0 = (cy - R - 128) >> 8, y1 = (cy + R + 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const lo = ((R - 128) >> 4) * ((R - 128) >> 4), hi = ((R + 128) >> 4) * ((R + 128) >> 4);
  const add = fade * 5;
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - cy) >> 4;
    const row = y * W;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - cx) >> 4;
      const d2 = dx * dx + dy * dy;
      if (R > 128 && d2 < lo || d2 >= hi) continue;
      const o = (row + x) * 3;
      const r = F[o] + add, g = F[o + 1] + add, b = F[o + 2] + add;
      F[o] = r > 255 ? 255 : r;
      F[o + 1] = g > 255 ? 255 : g;
      F[o + 2] = b > 255 ? 255 : b;
    }
  }
}

// stone tones: dark dolomite, a rust-red one, a grey one, a near-black one
const STONE = [[92, 74, 60], [124, 66, 46], [96, 96, 98], [58, 52, 50]];
function disc(F, cx, cy, R, tone, LX, LY, lit) {
  const x0 = (cx - R) >> 8, x1 = (cx + R) >> 8, y0 = (cy - R) >> 8, y1 = (cy + R) >> 8;
  const r2 = (R >> 4) * (R >> 4);
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - cy) >> 4;
    const row = (y & (H - 1)) * W;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - cx) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const o = (row + (x & (W - 1))) * 3;
      if (!lit) {
        F[o] = (F[o] * 150) >> 8;
        F[o + 1] = (F[o + 1] * 154) >> 8;
        F[o + 2] = (F[o + 2] * 168) >> 8;
        continue;
      }
      // a dome lit from the sun's side
      let l = 100 + tdiv(tdiv((dx * LX + dy * LY) >> 6, R >> 4) * 14, 4);
      l = l < 24 ? 24 : l > 480 ? 480 : l;
      const c = STONE[tone];
      const v0 = (c[0] * l) >> 8, v1 = (c[1] * l) >> 8, v2 = (c[2] * l) >> 8;
      F[o] = v0 > 255 ? 255 : v0;
      F[o + 1] = v1 > 255 ? 255 : v1;
      F[o + 2] = v2 > 255 ? 255 : v2;
    }
  }
}
