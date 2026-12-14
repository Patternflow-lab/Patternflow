// ===== Patternflow pattern =====
// Title:   Brimful
// Family:  overflow
// Idea:    Glowing liquid poured into the top glass of a pyramid of glasses brims over both sides into the two glasses below and seeps down every stem through a pinhole, so the tower fills and drains tier by tier, and each new bottle the pourer opens runs down a tier at a time and leaves every glass holding the colour of a different moment.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the champagne tower, each glass spilling half its overflow to each of the two below it, as in the puzzle of which glass fills first; original code, pattern round 475.
// Round:   475
// ===============================
// @matrix 64x128
// @knobs Tiers=-1..1, Coupe=0..4, Leak=-1..1, Aim=-1..1
//
// Knob 1: Tiers. How many tiers the tower has, three big glasses at -1, six at the opening and nine small ones at 1.
// Knob 2: Coupe. The shape of the glasses: tall narrow flutes at 0, round bowls at the opening and wide shallow coupes at 4.
// Knob 3: Leak. The pinhole in every glass: at -1 the glasses are sealed and a full tower stays full, at 1 they drain almost as fast as they fill and only the top tiers hold liquid.
// Knob 4: Aim. Where the pour lands: at -1 always in the top glass, at the opening it wanders about the top and now and then catches a glass of the second tier, at 1 it roams the whole width and fills the tower from the side.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 2400; // steps run before the first frame, 40 s
const MAXT = 9; // tiers at most
const MAXB = 45; // glasses at most
const MAXD = 40; // rows a bowl can be deep
const Y0 = 9; // the rim row of the top glass
const FLOOR = 123; // the rim row of the tray the tower stands in

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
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
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the bottles, in the order the pourer walks round them
const PAL = [
  255, 166, 34, // amber
  255, 92, 60, // coral
  255, 60, 132, // rose
  168, 84, 255, // violet
  64, 158, 255, // sky
  40, 226, 150, // mint
  196, 228, 52, // lime
];
const NPAL = 7;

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

// every glass: its volume and colour (256ths), what it spilt and leaked last step, and those smoothed for drawing
const VOL = new Float64Array(MAXB);
const CR = new Int32Array(MAXB);
const CG = new Int32Array(MAXB);
const CB = new Int32Array(MAXB);
const INV = new Float64Array(MAXB); // what comes in this step, and its colour times its volume
const INR = new Float64Array(MAXB);
const ING = new Float64Array(MAXB);
const INB = new Float64Array(MAXB);
const OVS = new Int32Array(MAXB); // spill, 4096ths of a full pour, smoothed
const LKS = new Int32Array(MAXB); // leak, the same
const HIT = new Int32Array(MAXB); // the pour is landing here, smoothed
// the bowl, a row at a time from the rim: half width, 256ths of an LED
const WB = new Int32Array(MAXD);
const CUM = new Int32Array(MAXD + 1); // the area of the bottom k rows
// the glow the liquid throws on the wall, on a grid of 8 LEDs
const GW = 9;
const GH = 17;
const GLR = new Int32Array(GW * GH);
const GLG = new Int32Array(GW * GH);
const GLB = new Int32Array(GW * GH);
const ROWR = new Int32Array(GW);
const ROWG = new Int32Array(GW);
const ROWB = new Int32Array(GW);
const FB = new Uint8Array(W * H * 3);

function newState() {
  return { init: false, tacc: 0 };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const tiersOf = (k1) => 3 + (((k1 + 4096) * 6 + 4096) >> 13);
const idx = (r, i) => ((r * (r + 1)) >> 1) + i;

// the shape of the glasses for this many tiers and this Coupe
function shape(st) {
  const n = st.n;
  st.P8 = Math.floor((64 << 8) / n);
  st.TH8 = Math.floor(((FLOOR - Y0) << 8) / n);
  const k2 = st.k2;
  // half width at the rim as 4096ths of the pitch, and depth as 4096ths of a tier: flute, bowl, coupe
  let hwf;
  let df;
  if (k2 <= 4096) {
    hwf = 1230 + (((1720 - 1230) * k2) >> 12);
    df = 2540 + (((1720 - 2540) * k2) >> 12);
  } else {
    hwf = 1720 + (((1966 - 1720) * (k2 - 4096)) >> 12);
    df = 1720 + (((980 - 1720) * (k2 - 4096)) >> 12);
  }
  const hw8 = (st.P8 * hwf) >> 12;
  let D = (st.TH8 * df + (1 << 19)) >> 20;
  if (D < 2) D = 2;
  if (D > MAXD) D = MAXD;
  st.D = D;
  for (let j = 0; j < D; j++) {
    const u = Math.floor(((2 * j + 1) << 12) / (2 * D));
    const u2 = (u * u) >> 12;
    const u6 = (((u2 * u2) >> 12) * u2) >> 12;
    const A = isqrt(16777216 - u * u); // a circle
    const B = isqrt(16777216 - u6 * 4096); // a flute's straight sides
    const C = (A + 4096 - u) >> 1; // a saucer
    const f = k2 <= 4096 ? B + (((A - B) * k2) >> 12) : A + (((C - A) * (k2 - 4096)) >> 12);
    let w = (hw8 * f) >> 12;
    if (w < 96) w = 96;
    WB[j] = w;
  }
  CUM[0] = 0;
  for (let k = 1; k <= D; k++) CUM[k] = CUM[k - 1] + 2 * WB[D - k];
  st.CAP = CUM[D];
  st.rref = Math.max(1, (st.CAP * 874) >> 16); // a full pour, a step
}

// a new tower when the tiers change: each glass takes what the glass at the same place in the old one held
function retier(st, n) {
  const old = st.n;
  const ov = new Float64Array(MAXB);
  const or = new Int32Array(MAXB);
  const og = new Int32Array(MAXB);
  const ob = new Int32Array(MAXB);
  const oldCap = st.CAP;
  for (let b = 0; b < MAXB; b++) {
    ov[b] = VOL[b];
    or[b] = CR[b];
    og[b] = CG[b];
    ob[b] = CB[b];
  }
  st.n = n;
  shape(st);
  for (let r = 0; r < n; r++) {
    const ro = old > 1 ? Math.floor((r * (old - 1) + ((n - 1) >> 1)) / Math.max(1, n - 1)) : 0;
    for (let i = 0; i <= r; i++) {
      const io = r > 0 ? Math.floor((i * ro + (r >> 1)) / r) : 0;
      const s = idx(ro, io);
      const b = idx(r, i);
      VOL[b] = oldCap > 0 ? Math.floor((ov[s] * st.CAP) / oldCap) : 0;
      CR[b] = or[s];
      CG[b] = og[s];
      CB[b] = ob[s];
      OVS[b] = 0;
      LKS[b] = 0;
      HIT[b] = 0;
    }
  }
  for (let b = idx(n, 0); b < MAXB; b++) VOL[b] = 0;
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.t = 0;
  st.n = 0;
  st.CAP = 0;
  st.n = tiersOf(st.k1);
  shape(st);
  for (let b = 0; b < MAXB; b++) {
    VOL[b] = 0;
    CR[b] = 0;
    CG[b] = 0;
    CB[b] = 0;
  }
  st.pal = rndInt(st, NPAL);
  st.mode = 0; // 0 pouring, 1 between bottles
  st.timer = 300 + rndInt(st, 300);
  st.glug = 0;
  st.ph1 = rndInt(st, 65536);
  st.ph2 = rndInt(st, 65536);
  st.ph3 = rndInt(st, 65536);
  st.aim = 8192;
  st.top8 = 0; // where the pour stream starts, and where its head has reached
  st.head8 = 128 << 8;
  st.vtop = 0;
  st.vhead = 0;
  st.target = 0; // the glass the pour lands in, -1 the tray
  st.tray = 0;
  st.tr = 0;
  st.tg = 0;
  st.tb = 0;
}

// how much of a glass is full, and the row its surface is in (from the rim) with how much of that row is liquid
function surface(st, v) {
  const D = st.D;
  let k = 0;
  while (k < D && CUM[k + 1] <= v) k++;
  if (k >= D) return { row: 0, part: 256 };
  const j = D - 1 - k;
  const part = Math.floor(((v - CUM[k]) * 256) / (2 * WB[j]));
  return { row: j, part };
}

function step(st) {
  const n = tiersOf(st.k1);
  if (n !== st.n) retier(st, n);
  st.t++;
  const t = st.t;
  // the pourer
  if (--st.timer <= 0) {
    if (st.mode === 0) {
      st.mode = 1;
      st.timer = 180 + rndInt(st, 240);
    } else {
      st.mode = 0;
      st.timer = 900 + rndInt(st, 900);
      st.pal = (st.pal + 1 + rndInt(st, 2) + NPAL) % NPAL;
      st.ph3 = rndInt(st, 65536);
    }
  }
  if (st.mode === 0 && st.glug <= 0 && rndInt(st, 1500) === 0) st.glug = 24;
  let rate = 0;
  if (st.mode === 0) {
    const s = (sinA(t * 37 + st.ph1) + sinA(t * 13 + st.ph2)) >> 1; // Q14
    rate = (st.rref * (2662 + ((s * 1434) >> 14))) >> 12;
    if (st.glug > 0) {
      rate = (rate * 5) >> 1;
      st.glug--;
    }
  }
  // where it lands
  let amp;
  if (st.k4 <= 0) amp = (((st.P8 * 2250) >> 12) * (st.k4 + 4096)) >> 12;
  else amp = ((st.P8 * 2250) >> 12) + ((((30 << 8) - ((st.P8 * 2250) >> 12)) * st.k4) >> 12);
  const wv = (sinA(t * 11 + st.ph3) * 3 + sinA(t * 29 + st.ph1 + st.ph3)) >> 2;
  st.aim = 8192 + ((amp * wv) >> 14);
  st.target = -1;
  for (let r = 0; r < st.n && st.target < 0; r++) {
    const left = 8192 - (((r + 1) * st.P8) >> 1);
    if (st.aim < left) continue;
    const i = Math.floor((st.aim - left) / st.P8);
    if (i > r) continue;
    const cx = left + i * st.P8 + (st.P8 >> 1);
    if (Math.abs(st.aim - cx) < WB[0]) st.target = idx(r, i);
  }
  // the stream's two ends fall once the pour stops, and its head falls when it starts
  if (rate > 0) {
    st.top8 = 0;
    st.vtop = 0;
    if (st.head8 < (128 << 8)) {
      st.vhead += 30;
      st.head8 += st.vhead;
    }
  } else {
    st.vtop += 30;
    st.top8 += st.vtop;
    if (st.top8 >= st.head8) {
      st.head8 = 0;
      st.vhead = 0;
    }
  }
  // the liquid, tier by tier
  for (let b = 0; b < MAXB; b++) {
    INV[b] = 0;
    INR[b] = 0;
    ING[b] = 0;
    INB[b] = 0;
  }
  const pr = PAL[st.pal * 3] << 8;
  const pg = PAL[st.pal * 3 + 1] << 8;
  const pb = PAL[st.pal * 3 + 2] << 8;
  let trayIn = 0;
  let trayR = 0;
  let trayG = 0;
  let trayB = 0;
  if (rate > 0) {
    if (st.target >= 0) {
      INV[st.target] += rate;
      INR[st.target] += pr * rate;
      ING[st.target] += pg * rate;
      INB[st.target] += pb * rate;
    } else {
      trayIn += rate;
      trayR += pr * rate;
      trayG += pg * rate;
      trayB += pb * rate;
    }
  }
  let lam;
  if (st.k3 <= 0) lam = (109 * (st.k3 + 4096)) >> 12;
  else lam = 109 + ((437 * st.k3) >> 12);
  const CAP = st.CAP;
  const rref = st.rref;
  for (let r = 0; r < st.n; r++) {
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      let v = VOL[b] + INV[b];
      if (INV[b] > 0) {
        CR[b] = Math.floor((CR[b] * VOL[b] + INR[b]) / v);
        CG[b] = Math.floor((CG[b] * VOL[b] + ING[b]) / v);
        CB[b] = Math.floor((CB[b] * VOL[b] + INB[b]) / v);
      }
      let over = 0;
      if (v > CAP) {
        over = v - CAP;
        v = CAP;
      }
      let lk = Math.floor((v * lam + 65535) / 65536);
      if (lk > v) lk = v;
      v -= lk;
      VOL[b] = v;
      const os = Math.min(16384, Math.floor((over * 4096) / rref));
      const ls = Math.min(16384, Math.floor((lk * 4096 * 8) / rref));
      OVS[b] += (os - OVS[b]) >> 3;
      LKS[b] += (ls - LKS[b]) >> 4;
      HIT[b] += ((b === st.target && rate > 0 ? 4096 : 0) - HIT[b]) >> 3;
      const down = over + lk;
      if (down > 0) {
        const cr = CR[b];
        const cg = CG[b];
        const cb = CB[b];
        if (r + 1 < st.n) {
          const h = Math.floor(down / 2);
          const c1 = idx(r + 1, i);
          INV[c1] += h;
          INR[c1] += cr * h;
          ING[c1] += cg * h;
          INB[c1] += cb * h;
          const c2 = c1 + 1;
          INV[c2] += down - h;
          INR[c2] += cr * (down - h);
          ING[c2] += cg * (down - h);
          INB[c2] += cb * (down - h);
        } else {
          trayIn += down;
          trayR += cr * down;
          trayG += cg * down;
          trayB += cb * down;
        }
      }
    }
  }
  // the tray catches what the bottom tier spills and drains
  if (trayIn > 0) {
    const v = st.tray + trayIn;
    st.tr = Math.floor((st.tr * st.tray + trayR) / v);
    st.tg = Math.floor((st.tg * st.tray + trayG) / v);
    st.tb = Math.floor((st.tb * st.tray + trayB) / v);
    st.tray = v;
  }
  st.tray -= Math.floor((st.tray * 300 + 65535) / 65536);
  st.rate = rate;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
    for (let k = 0; k < PRE; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function put(i, r, g, b) {
  FB[i] = r > 255 ? 255 : r;
  FB[i + 1] = g > 255 ? 255 : g;
  FB[i + 2] = b > 255 ? 255 : b;
}
function addPx(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  put(i, FB[i] + r, FB[i + 1] + g, FB[i + 2] + b);
}

// a falling thread of liquid from row y0 to row y1 about x8, w8 wide, its colour in 256ths, brightness 4096ths
function thread(st, x8, w8, y0, y1, cr, cg, cb, br, ph) {
  const xa = x8 - (w8 >> 1);
  const xb = x8 + (w8 >> 1);
  const c0 = xa >> 8;
  const c1 = (xb - 1) >> 8;
  for (let y = y0; y < y1; y++) {
    if (y < 0 || y >= H) continue;
    const bead = 3072 + (sinA(y * 2900 - st.t * 4100 + ph) >> 4);
    const k = (br * bead) >> 12;
    for (let c = c0; c <= c1; c++) {
      const lo = Math.max(xa, c << 8);
      const hi = Math.min(xb, (c + 1) << 8);
      if (hi <= lo) continue;
      const cov = ((hi - lo) * k) >> 8;
      addPx(c, y, (cr * cov) >> 20, (cg * cov) >> 20, (cb * cov) >> 20);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const P8 = st.P8;
  const TH8 = st.TH8;
  const D = st.D;
  const CAP = st.CAP;
  // the glow the liquid throws on the wall behind
  GLR.fill(0);
  GLG.fill(0);
  GLB.fill(0);
  for (let r = 0; r < n; r++) {
    const ry = Y0 + ((r * TH8) >> 8) + (D >> 1);
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const f = Math.floor((VOL[b] * 4096) / CAP);
      const gx = cx >> 11;
      const gy = ry >> 3;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = gx + dx;
          const y = gy + dy;
          if (x < 0 || x >= GW || y < 0 || y >= GH) continue;
          const wgt = (f * (dx * dx + dy * dy === 0 ? 40 : dx * dx + dy * dy <= 2 ? 22 : 8)) >> 12;
          const g = y * GW + x;
          GLR[g] += (CR[b] >> 8) * wgt;
          GLG[g] += (CG[b] >> 8) * wgt;
          GLB[g] += (CB[b] >> 8) * wgt;
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    const gy = y >> 3;
    const fy = y & 7;
    for (let gx = 0; gx < GW; gx++) {
      const a = gy * GW + gx;
      const c = Math.min(GH - 1, gy + 1) * GW + gx;
      ROWR[gx] = (GLR[a] * (8 - fy) + GLR[c] * fy) >> 3;
      ROWG[gx] = (GLG[a] * (8 - fy) + GLG[c] * fy) >> 3;
      ROWB[gx] = (GLB[a] * (8 - fy) + GLB[c] * fy) >> 3;
    }
    const br = 10 + ((y * 8) >> 7);
    const bg = 7 + ((y * 4) >> 7);
    const bb = 16 + ((y * 6) >> 7);
    let i = y * W * 3;
    for (let gx = 0; gx < 8; gx++) {
      let vr = ROWR[gx] << 3;
      let vg = ROWG[gx] << 3;
      let vb = ROWB[gx] << 3;
      const er = ROWR[gx + 1] - ROWR[gx];
      const eg = ROWG[gx + 1] - ROWG[gx];
      const eb = ROWB[gx + 1] - ROWB[gx];
      for (let j = 0; j < 8; j++, i += 3, vr += er, vg += eg, vb += eb) {
        put(i, br + (vr >> 13), bg + (vg >> 13), bb + (vb >> 13));
      }
    }
  }
  // the tray
  {
    const f = Math.min(4096, Math.floor((st.tray * 4096) / (CAP * 2)));
    for (let y = FLOOR; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        if (y === FLOOR) {
          const v = 40 + ((x * 30) >> 6);
          put(i, v, v + 4, v + 10);
        } else {
          const k = (f * (230 - (y - FLOOR) * 30)) >> 12;
          const s = 18 + ((sinA(x * 3100 + y * 900 + st.t * 600) * 10) >> 14);
          put(i, ((st.tr * k) >> 16) + s, ((st.tg * k) >> 16) + s, ((st.tb * k) >> 16) + s + 6);
        }
      }
    }
  }
  // the glasses
  for (let r = 0; r < n; r++) {
    const rim = Y0 + ((r * TH8) >> 8);
    const foot = Y0 + (((r + 1) * TH8) >> 8) - 1;
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const sf = surface(st, VOL[b]);
      const lr = CR[b] >> 8;
      const lg = CG[b] >> 8;
      const lb = CB[b] >> 8;
      for (let j = 0; j < D; j++) {
        const y = rim + j;
        if (y < 0 || y >= H) continue;
        const w = WB[j];
        const x0 = (cx - w - 256) >> 8;
        const x1 = (cx + w + 255) >> 8;
        const wet = j > sf.row || (j === sf.row && sf.part > 0);
        const wpart = j > sf.row ? 256 : j === sf.row ? sf.part : 0;
        for (let x = x0; x <= x1; x++) {
          if (x < 0 || x >= W) continue;
          const px = (x << 8) + 128;
          const dx = px - cx;
          const edge = w - Math.abs(dx);
          if (edge < -256) continue;
          const i3 = (y * W + x) * 3;
          // the glass wall: a highlight down the left, dimmer on the right
          const hl = dx < 0 ? 64 + Math.floor((80 * (D - j)) / D) : 34;
          let gr = (hl * 210) >> 8;
          let gg = (hl * 230) >> 8;
          let gb = hl;
          if (j === 0) {
            gr += dx < 0 ? 90 : 50;
            gg += dx < 0 ? 90 : 50;
            gb += dx < 0 ? 90 : 50;
          }
          if (edge < 0) {
            const cov = 256 + edge;
            put(i3, FB[i3] + ((gr * cov) >> 9), FB[i3 + 1] + ((gg * cov) >> 9), FB[i3 + 2] + ((gb * cov) >> 9));
            continue;
          }
          // inside: liquid below the surface, the empty glass above
          let ir;
          let ig;
          let ib;
          if (wet) {
            const deep = j - sf.row;
            let s = 256 - deep * 6;
            if (dx < -(w >> 1) && dx > -((w * 5) >> 3)) s += 40;
            if (s < 150) s = 150;
            ir = (lr * s) >> 8;
            ig = (lg * s) >> 8;
            ib = (lb * s) >> 8;
            if (j === sf.row || (j === sf.row + 1 && sf.part < 128)) {
              ir += (255 - ir) >> 2;
              ig += (255 - ig) >> 2;
              ib += (255 - ib) >> 2;
            }
            if (wpart < 256) {
              ir = (ir * wpart + 12 * (256 - wpart)) >> 8;
              ig = (ig * wpart + 13 * (256 - wpart)) >> 8;
              ib = (ib * wpart + 18 * (256 - wpart)) >> 8;
            }
          } else {
            ir = 12;
            ig = 13;
            ib = 18;
          }
          if (edge < 256) {
            const k = 256 - edge;
            ir = (ir * edge + Math.min(255, gr + (ir >> 1)) * k) >> 8;
            ig = (ig * edge + Math.min(255, gg + (ig >> 1)) * k) >> 8;
            ib = (ib * edge + Math.min(255, gb + (ib >> 1)) * k) >> 8;
          }
          put(i3, ir, ig, ib);
        }
      }
      // the stem and the foot, lit by what runs down it
      const sx = cx >> 8;
      const lk = LKS[b];
      for (let y = rim + D; y < foot; y++) {
        if (y < 0 || y >= H) continue;
        addPx(sx, y, 20 + ((lr * lk) >> 13), 22 + ((lg * lk) >> 13), 26 + ((lb * lk) >> 13));
      }
      const fw = (P8 * 1100) >> 12;
      for (let x = (cx - fw) >> 8; x <= (cx + fw) >> 8; x++) addPx(x, foot, 34, 38, 46);
    }
  }
  // what spills over the rims, and the pour
  for (let r = 0; r < n; r++) {
    const rim = Y0 + ((r * TH8) >> 8);
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const os = OVS[b];
      if (os < 40) continue;
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const w8 = 160 + Math.min(360, (os * 360) >> 12);
      const br = Math.min(4096, 1200 + os);
      for (let s = -1; s <= 1; s += 2) {
        const x8 = cx + s * (WB[0] + 96);
        let y1;
        if (r + 1 < n) {
          const c = idx(r + 1, s < 0 ? i : i + 1);
          const sf = surface(st, VOL[c]);
          y1 = Y0 + (((r + 1) * TH8) >> 8) + sf.row + 1;
        } else y1 = FLOOR + 1;
        thread(st, x8, w8, rim, y1, CR[b], CG[b], CB[b], br, b * 9000 + s * 3000);
      }
    }
  }
  if (st.head8 > st.top8) {
    let y1 = H;
    if (st.target >= 0) {
      let r = 0;
      while (idx(r + 1, 0) <= st.target) r++;
      const sf = surface(st, VOL[st.target]);
      y1 = Y0 + ((r * TH8) >> 8) + sf.row + 1;
    } else y1 = FLOOR + 1;
    const ye = Math.min(y1, st.head8 >> 8);
    const c = st.pal * 3;
    thread(st, st.aim, 420, st.top8 >> 8, ye, PAL[c] << 8, PAL[c + 1] << 8, PAL[c + 2] << 8, 3600, 777);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
