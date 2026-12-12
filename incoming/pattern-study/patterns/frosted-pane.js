// ===== Patternflow pattern =====
// Title:   Frosted Pane
// Family:  glass
// Idea:    Coloured shapes drift through the depth behind a pane of frosted glass, each blurred and milked over by as much as it stands back from the pane, so the far ones melt into soft glows that run together and the near ones firm up into edges, and one that comes forward and presses on the glass shows the only sharp edge on the panel, a flat patch a little brighter than the soft body round it, until it lets go and sinks back into the haze.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 435; a diffusing pane blurs what lies behind it in proportion to its distance, as a frosted shower door does
// Round:   435
// ===============================
// @matrix 64x128
// @knobs Frost=-1..1, Crowd=0..4, Lean=-1..1, Form=-1..1
//
// Knob 1: Frost. How fast the blur grows with distance from the pane: clear glass at -1, where every shape is sharp and depth shows only in size and overlap, a blur of seven LEDs at the back at 0, and sixteen at 1, where only what touches the glass has an edge.
// Knob 2: Crowd. How many shapes stand behind the glass, three at 0, seven or eight at 2 and twelve at 4. A shape the knob has only part let in waits far back in the haze and comes forward as it is let in.
// Knob 3: Lean. Where the shapes keep in depth: far back at -1, a haze of overlapping glows that seldom comes forward, spread through the depth at 0, and crowding the pane at 1, where they press on it often.
// Knob 4: Form. What the shapes are: round discs at -1, discs and bars at 0, hoops opening among them from 0.2, and long bars and hollow hoops at 1, each shape stretching or opening on its own as the knob turns.

const W = 64;
const H = 128;
const NMAX = 12; // shapes kept, the Crowd knob shows the first three to twelve
const TICK = 16667; // the world steps 60 times a second
const WARM = 90; // steps run before the first frame
const SIG0 = 96; // the least blur, 3/8 of an LED in Q8, so every edge is smooth
const ZC = 5243; // depth (Q16) under which a shape presses on the glass
const NPAL = 6;

// Gaussian blur of a disc: the share of a unit 2D normal centred d from the middle of a disc of
// radius R that falls inside it, with b = R/sigma at 17 rows 0..8 by 1/2 and t = (d - R)/sigma at
// 53 columns -8..5 by 1/4, out of 255 (the Rice distribution's CDF, worked out once off the panel)
const COV = new Uint8Array([
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
  30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,29,27,23,19,14,10,7,5,3,2,1,0,0,0,0,0,0,0,0,0,0,0,
  100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,98,91,81,68,55,42,30,21,14,8,5,3,1,1,0,0,0,0,0,0,0,0,0,0,
  172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,169,161,148,131,111,91,71,53,38,26,17,10,6,3,2,1,0,0,0,0,0,0,0,0,0,0,
  220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,218,212,201,186,168,147,124,101,79,59,42,29,19,12,7,4,2,1,0,0,0,0,0,0,0,0,0,0,
  244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,243,239,233,224,212,196,177,155,131,107,84,63,45,31,20,12,7,4,2,1,0,0,0,0,0,0,0,0,0,0,
  252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,250,248,244,238,229,216,200,181,159,135,110,87,65,47,32,21,13,8,4,2,1,1,0,0,0,0,0,0,0,0,0,
  254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,253,252,249,245,239,231,219,203,184,162,138,113,89,67,48,33,22,13,8,4,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,252,250,246,241,232,220,205,186,164,140,115,90,68,49,34,22,14,8,5,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,250,247,241,233,221,206,187,165,141,116,92,69,50,35,23,14,8,5,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,247,242,234,222,207,188,167,142,117,93,70,51,35,23,14,8,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,247,242,234,223,208,189,168,143,118,94,71,51,35,23,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,248,242,235,223,209,190,168,144,119,94,72,52,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,209,191,169,145,120,95,72,52,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,210,191,170,145,120,95,73,53,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,210,192,170,146,121,96,73,53,37,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,236,225,210,192,170,146,121,96,73,53,37,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
]);

// six palettes of five colours, each colour bright enough to stay a colour on the panel
const PAL = [
  [240, 64, 40, 40, 90, 240, 255, 196, 30, 20, 190, 170, 235, 100, 170],
  [40, 220, 210, 120, 240, 160, 255, 110, 90, 50, 110, 250, 250, 230, 90],
  [170, 90, 255, 255, 110, 200, 70, 210, 255, 220, 170, 255, 255, 200, 150],
  [170, 240, 60, 255, 220, 40, 255, 140, 40, 40, 210, 200, 250, 250, 220],
  [255, 90, 60, 255, 170, 60, 230, 50, 120, 255, 220, 150, 120, 80, 255],
  [120, 230, 200, 80, 160, 255, 230, 240, 250, 160, 120, 255, 80, 250, 150],
];
const PAVG = new Int32Array(NPAL * 3);
for (let p = 0; p < NPAL; p++)
  for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let k = 0; k < 5; k++) s += PAL[p][k * 3 + c];
    PAVG[p * 3 + c] = (s / 5) | 0;
  }

// perspective: a shape at depth z looks 1/(1 + z/2) as large, Q12, z in 256 steps
const PERS = new Int32Array(257);
for (let i = 0; i <= 256; i++) PERS[i] = ((4096 * 512) / (512 + i)) | 0;
// the pane's own faint light, brighter at the top, Q8
const GRAD = new Int32Array(H);
for (let y = 0; y < H; y++) GRAD[y] = 300 - ((y * 150) >> 7);

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
const rndInt = (n) => (((rnd32() >>> 16) * n) >>> 16);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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

function newState() {
  const I = () => new Int32Array(NMAX);
  return {
    init: false,
    acc: 0,
    x: I(), y: I(), x1: I(), y1: I(), tx: I(), ty: I(), tt: I(),
    z: I(), z1: I(), tz: I(), zt: I(), touch: I(),
    r: I(), lm: I(), hm: I(), re: I(), rh: I(), ang: I(), av: I(),
    ci: I(), op: I(), cr: I(), cg: I(), cb: I(),
    pc: 0, palT: 0, hr: 0, hg: 0, hb: 0,
    k1: 0, k2: 8192, k3: 0, k4: 246,
    order: I(),
    zk: I(),
  };
}

function init(st) {
  st.pc = rndInt(NPAL);
  st.palT = 4200 + rndInt(4200);
  for (let i = 0; i < NMAX; i++) {
    place(st, i, i);
    st.x[i] = st.x1[i] = st.tx[i];
    st.y[i] = st.y1[i] = st.ty[i];
    st.tt[i] = 120 + rndInt(480);
    st.r[i] = 1280 + rndInt(1920); // 5 to 12.5 LEDs, Q8
    st.lm[i] = 768 + rndInt(2304); // a bar reaches 3 to 12 LEDs either side of its middle
    st.hm[i] = 1843 + rndInt(942); // a hoop's hole is 0.45 to 0.68 of its radius, Q12
    st.re[i] = rndInt(4096);
    st.rh[i] = rndInt(4096);
    st.ang[i] = rndInt(65536);
    st.av[i] = (8 + rndInt(24)) * (rndInt(2) ? 1 : -1);
    st.ci[i] = rndInt(5);
    st.op[i] = st.pc;
    const p = PAL[st.pc];
    st.cr[i] = p[st.ci[i] * 3] << 8;
    st.cg[i] = p[st.ci[i] * 3 + 1] << 8;
    st.cb[i] = p[st.ci[i] * 3 + 2] << 8;
    if (i === 0) {
      // the first shape is on the glass when the panel opens
      st.z[i] = st.z1[i] = st.tz[i] = 0;
      st.zt[i] = 240 + rndInt(120);
      st.touch[i] = 1;
    } else {
      st.z[i] = st.z1[i] = st.tz[i] = 5243 + rndInt(60293);
      st.zt[i] = 60 + rndInt(420);
      st.touch[i] = 0;
    }
  }
  st.hr = PAVG[st.pc * 3] * 10 + 18 * 256;
  st.hg = PAVG[st.pc * 3 + 1] * 10 + 20 * 256;
  st.hb = PAVG[st.pc * 3 + 2] * 10 + 26 * 256;
}

function retarget(st, i) {
  let touching = 0;
  for (let j = 0; j < NMAX; j++) if (j !== i && st.touch[j]) touching++;
  const k3 = st.k3;
  const p = 737 + ((k3 * 491) >> 12); // a touch about one time in five, more when the shapes lean in
  if (touching < 2 && rndInt(4096) < p) {
    st.tz[i] = 0;
    st.zt[i] = 420 + rndInt(240);
    st.touch[i] = 1;
  } else {
    const u = rndInt(4096);
    const near = (u * u) >> 12;
    const far = 4096 - (((4096 - u) * (4096 - u)) >> 12);
    const zz = k3 >= 0 ? u + (((near - u) * k3) >> 12) : u + (((far - u) * -k3) >> 12);
    st.tz[i] = 5243 + ((zz * 60293) >> 12);
    st.zt[i] = 300 + rndInt(540);
    st.touch[i] = 0;
  }
}

// a new place to drift to: the best of three draws, the one farthest from where the others are heading
function place(st, i, n) {
  let best = -1;
  for (let c = 0; c < 3; c++) {
    const cx = 6 + rndInt(52);
    const cy = 6 + rndInt(116);
    let m = 1 << 30;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = cx - (st.tx[j] >> 16);
      const dy = cy - (st.ty[j] >> 16);
      const d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > best) {
      best = m;
      st.tx[i] = cx << 16;
      st.ty[i] = cy << 16;
    }
  }
}

function step(st) {
  if (--st.palT <= 0) {
    st.pc = (st.pc + 1 + rndInt(NPAL - 1)) % NPAL;
    st.palT = 4200 + rndInt(4200);
  }
  st.hr += (PAVG[st.pc * 3] * 10 + 18 * 256 - st.hr) >> 8;
  st.hg += (PAVG[st.pc * 3 + 1] * 10 + 20 * 256 - st.hg) >> 8;
  st.hb += (PAVG[st.pc * 3 + 2] * 10 + 26 * 256 - st.hb) >> 8;
  for (let i = 0; i < NMAX; i++) {
    if (--st.tt[i] <= 0) {
      place(st, i, (1023 + ((st.k2 * 576) >> 12)) >> 8);
      st.tt[i] = 360 + rndInt(600);
    }
    st.x1[i] += (st.tx[i] - st.x1[i]) >> 7;
    st.x[i] += (st.x1[i] - st.x[i]) >> 7;
    st.y1[i] += (st.ty[i] - st.y1[i]) >> 7;
    st.y[i] += (st.y1[i] - st.y[i]) >> 7;
    if (--st.zt[i] <= 0) retarget(st, i);
    st.z1[i] += (st.tz[i] - st.z1[i]) >> 6;
    st.z[i] += (st.z1[i] - st.z[i]) >> 6;
    st.ang[i] = (st.ang[i] + st.av[i]) & 65535;
    if (st.z[i] > 49152) st.op[i] = st.pc; // deep in the haze a shape takes the new palette unseen
    const p = PAL[st.op[i]];
    const c = st.ci[i] * 3;
    st.cr[i] += ((p[c] << 8) - st.cr[i]) >> 6;
    st.cg[i] += ((p[c + 1] << 8) - st.cg[i]) >> 6;
    st.cb[i] += ((p[c + 2] << 8) - st.cb[i]) >> 6;
  }
}

export function setup(params) {
  params.st = newState();
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.acc += us;
  while (st.acc >= TICK) {
    st.acc -= TICK;
    step(st);
  }
}

// blurred coverage of a disc, 0..255. covSet blends the two table rows for a radius r8 and a blur s8
// (Q8 LEDs) into one row (Q8) in slot j, and cov reads slot j at distance d8 from the disc's middle
const CB = new Int32Array(2 * 53);
const CINV = new Int32Array(2);
const CR8 = new Int32Array(2);
const CS8 = new Int32Array(2);
function covSet(j, r8, s8) {
  const bq = ((r8 << 9) / s8) | 0;
  let row = 15 * 53;
  let fr = 256;
  if (bq < 4096) {
    row = (bq >> 8) * 53;
    fr = bq & 255;
  }
  const o = j * 53;
  for (let c = 0; c < 53; c++) {
    const a = COV[row + c];
    CB[o + c] = a * 256 + (COV[row + 53 + c] - a) * fr;
  }
  CINV[j] = ((1 << 20) / s8) | 0;
  CR8[j] = r8;
  CS8[j] = s8;
}
function cov(j, d8) {
  let q = d8 - CR8[j] + (CS8[j] << 3);
  if (q < 0) q = 0;
  const cq = (q * CINV[j]) >> 10;
  let col;
  let fc;
  if (cq >= 13312) {
    col = 51;
    fc = 256;
  } else {
    col = cq >> 8;
    fc = cq & 255;
  }
  const o = j * 53 + col;
  const a = CB[o];
  return (a * 256 + (CB[o + 1] - a) * fc) >> 16;
}

// sqrt((k + 1/2)/128) in Q12: the distance at step k of a profile, as a share of its reach
const SQK = new Int32Array(128);
for (let k = 0; k < 128; k++) SQK[k] = isqrt((2 * k + 1) * 65536);

const RB = new Int16Array(W * H);
const GB = new Int16Array(W * H);
const BB = new Int16Array(W * H);
// the far shapes, blurred by two LEDs or more, are laid at half the panel's resolution and lifted once
const W2 = W >> 1;
const H2 = H >> 1;
const RH = new Int16Array(W2 * H2);
const GH = new Int16Array(W2 * H2);
const BH = new Int16Array(W2 * H2);
const LUT = new Int32Array(128);
const MILK = [200, 214, 240];

// one shape over the buffers: a disc, bar or hoop of radius r8 (hole ri8, half length l8), blurred by s8,
// on the half-resolution buffers when lo is 1
function layer(sx4, sy4, r8, ri8, l8, s8, ang, cr, cg, cb, w8, om, lo) {
  const c8r = cr << 8;
  const c8g = cg << 8;
  const c8b = cb << 8;
  const dm8 = r8 + 3 * s8 + 64;
  const D2 = (dm8 * dm8) >> 8;
  const KM = ((128 << 16) / D2) | 0;
  covSet(0, r8, s8);
  if (ri8) covSet(1, ri8, s8);
  // six blurs past the hole's edge the hole no longer shows
  const hz = ri8 ? ri8 + 6 * s8 : 0;
  for (let k = 0; k < 128; k++) {
    const d8 = (SQK[k] * dm8) >> 12;
    let v = cov(0, d8);
    if (d8 < hz) v -= cov(1, d8);
    v = (v * w8) >> 8;
    LUT[k] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  const a10 = ang >> 6;
  const ca = SIN[(a10 + 256) & 1023];
  const sa = SIN[a10];
  // the box round a bar turned by ang: its half length shows across by cos and down by sin
  const ex4 = (dm8 + ((l8 * (ca < 0 ? -ca : ca)) >> 14)) >> 4;
  const ey4 = (dm8 + ((l8 * (sa < 0 ? -sa : sa)) >> 14)) >> 4;
  let xa = (sx4 - ex4) >> 4;
  let xb = ((sx4 + ex4) >> 4) + 1;
  let ya = (sy4 - ey4) >> 4;
  let yb = ((sy4 + ey4) >> 4) + 1;
  if (xa < 0) xa = 0;
  if (ya < 0) ya = 0;
  if (xb > W - 1) xb = W - 1;
  if (yb > H - 1) yb = H - 1;
  if (xa > xb || ya > yb) return;
  const l4 = l8 >> 4;
  const sh = lo;
  if (sh) {
    xa &= ~1;
    ya &= ~1;
  }
  const R = sh ? RH : RB;
  const G = sh ? GH : GB;
  const B = sh ? BH : BB;
  const st = 1 << sh;
  const half = 8 << sh;
  const dca = ca << (4 + sh);
  const dsa = sa << (4 + sh);
  for (let y = ya; y <= yb; y += st) {
    const dy4 = (y << 4) + half - sy4;
    const dx4 = (xa << 4) + half - sx4;
    let uq = dx4 * ca + dy4 * sa;
    let vq = dy4 * ca - dx4 * sa;
    const ob = sh ? (y >> 1) * W2 : y * W;
    // a row crosses the shape once, so it ends where it first comes back out
    let inn = 0;
    for (let x = xa; x <= xb; x += st, uq += dca, vq -= dsa) {
      const u4 = uq >> 14;
      const v4 = vq >> 14;
      let e = (u4 < 0 ? -u4 : u4) - l4;
      if (e < 0) e = 0;
      const d2 = e * e + v4 * v4;
      if (d2 >= D2) {
        if (inn) break;
        continue;
      }
      inn = 1;
      const a = LUT[(d2 * KM) >> 16];
      if (!a) continue;
      const o = ob + (x >> sh);
      R[o] += ((c8r - R[o] * om) * a) >> 16;
      G[o] += ((c8g - G[o] * om) * a) >> 16;
      B[o] += ((c8b - B[o] * om) * a) >> 16;
    }
  }
}

// the pane's own glow, on the full buffers or the half ones
function ground(st, lo) {
  const hr = st.hr >> 8;
  const hg = st.hg >> 8;
  const hb = st.hb >> 8;
  const w = lo ? W2 : W;
  const h = lo ? H2 : H;
  for (let y = 0; y < h; y++) {
    const g = lo ? (GRAD[2 * y] + GRAD[2 * y + 1]) >> 1 : GRAD[y];
    const r = (hr * g) >> 8;
    const gg = (hg * g) >> 8;
    const b = (hb * g) >> 8;
    const R = lo ? RH : RB;
    const G = lo ? GH : GB;
    const B = lo ? BH : BB;
    const o = y * w;
    for (let x = 0; x < w; x++) {
      R[o + x] = r;
      G[o + x] = gg;
      B[o + x] = b;
    }
  }
}

// the half buffers onto the full ones, each LED 9/16 its own cell, 3/16 each of the two beside it and 1/16 the
// corner: down first into one row of cells, then across into two LEDs a cell
const TR = new Int32Array(W2);
const TG = new Int32Array(W2);
const TB = new Int32Array(W2);
function lift() {
  for (let y = 0; y < H; y++) {
    const c0 = y >> 1;
    let c1 = y & 1 ? c0 + 1 : c0 - 1;
    if (c1 < 0) c1 = 0;
    if (c1 > H2 - 1) c1 = H2 - 1;
    const p = c0 * W2;
    const q = c1 * W2;
    for (let e = 0; e < W2; e++) {
      TR[e] = 3 * RH[p + e] + RH[q + e];
      TG[e] = 3 * GH[p + e] + GH[q + e];
      TB[e] = 3 * BH[p + e] + BH[q + e];
    }
    let o = y * W;
    for (let e = 0; e < W2; e++, o += 2) {
      const el = e > 0 ? e - 1 : 0;
      const er = e < W2 - 1 ? e + 1 : W2 - 1;
      const r3 = 3 * TR[e];
      const g3 = 3 * TG[e];
      const b3 = 3 * TB[e];
      RB[o] = (r3 + TR[el]) >> 4;
      GB[o] = (g3 + TG[el]) >> 4;
      BB[o] = (b3 + TB[el]) >> 4;
      RB[o + 1] = (r3 + TR[er]) >> 4;
      GB[o + 1] = (g3 + TG[er]) >> 4;
      BB[o + 1] = (b3 + TB[er]) >> 4;
    }
  }
}

// how far back a shape is drawn: Lean pulls depth toward the glass (z squared) or back (1 - (1 - z) squared)
function zeff(z, k3) {
  const u = z >> 4;
  const t = k3 >= 0 ? (u * u) >> 12 : 4096 - (((4096 - u) * (4096 - u)) >> 12);
  const m = k3 >= 0 ? k3 : -k3;
  return (u + (((t - u) * m) >> 12)) << 4;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const k1 = st.k1;
  const smax = k1 <= 0 ? 1792 + ((k1 * 1664) >> 12) : 1792 + ((k1 * 2304) >> 12);
  const cnt8 = 768 + ((st.k2 * 576) >> 12);
  const f = (st.k4 + 4096) >> 1;
  // a shape the Crowd knob has only part let in waits further back in the haze, by as much as it is not yet in
  const zk = st.zk;
  for (let i = 0; i < NMAX; i++) {
    let w8 = cnt8 - (i << 8);
    if (w8 < 0) w8 = 0;
    if (w8 > 256) w8 = 256;
    zk[i] = st.z[i] + ((65536 - st.z[i]) >> 8) * (256 - w8);
  }
  // far to near
  const ord = st.order;
  for (let i = 0; i < NMAX; i++) {
    let j = i;
    while (j > 0 && zk[ord[j - 1]] < zk[i]) {
      ord[j] = ord[j - 1];
      j--;
    }
    ord[j] = i;
  }
  // 0 before anything is laid, 1 while the far shapes go on the half buffers, 2 once they are lifted
  let ph = 0;
  for (let n = 0; n < NMAX; n++) {
    const i = ord[n];
    let w8 = cnt8 - (i << 8);
    if (w8 <= 0) continue;
    if (w8 > 256) w8 = 256;
    const z = zeff(zk[i], st.k3);
    const pers = PERS[z >> 8];
    const sx4 = (2097152 + ((((st.x[i] - 2097152) >> 4) * pers) >> 8)) >> 12;
    const sy4 = (4194304 + ((((st.y[i] - 4194304) >> 4) * pers) >> 8)) >> 12;
    const cc = z < ZC ? (((ZC - z) << 12) / ZC) | 0 : 0;
    const r8 = (st.r[i] * pers) >> 12;
    let fe = 2 * f - st.re[i];
    if (fe < 0) fe = 0;
    if (fe > 4096) fe = 4096;
    const l8 = (((st.lm[i] * fe) >> 12) * pers) >> 12;
    // no hoops below Form 0.2; above it each shape opens at its own point, all of them by 1
    let fh = (f - 2458 - ((st.rh[i] * 1126) >> 12)) * 8;
    if (fh < 0) fh = 0;
    if (fh > 4096) fh = 4096;
    let ri8 = (r8 * ((st.hm[i] * fh) >> 12)) >> 12;
    if (ri8 > r8 - 640) ri8 = r8 - 640;
    if (ri8 < 256) ri8 = 0;
    // the body curves away from the glass, so even a shape that touches it is soft round its contact
    const s8 = SIG0 + (((smax - SIG0) * ((z >> 4) + 205)) >> 12);
    // colour: the frost that blurs a shape also scatters a cool milk over it, 45 % of it by a blur of seven LEDs
    let mix = ((s8 - SIG0) * 1086) >> 10;
    if (mix > 1843) mix = 1843;
    let cr = st.cr[i] >> 8;
    let cg = st.cg[i] >> 8;
    let cb = st.cb[i] >> 8;
    cr += ((MILK[0] - cr) * mix) >> 12;
    cg += ((MILK[1] - cg) * mix) >> 12;
    cb += ((MILK[2] - cb) * mix) >> 12;
    // a blurred shape's light is spread thin, lift it a little so it still glows
    let gq = ((s8 << 8) / r8) | 0;
    if (gq > 256) gq = 256;
    const gain = 256 + gq;
    // a far shape is light seen through the frost and adds to what is behind it; a near one covers it
    let om = 256 - ((z * 5) >> 10);
    if (om < 0) om = 0;
    const lo = ph !== 2 && s8 >= 512 ? 1 : 0;
    if (ph === 0) {
      ground(st, lo);
      ph = lo ? 1 : 2;
    } else if (ph === 1 && !lo) {
      lift();
      ph = 2;
    }
    layer(sx4, sy4, r8, ri8, l8, s8, st.ang[i], cr, cg, cb, (w8 * gain) >> 8, om, lo);
    if (cc) {
      // the contact patch: the part flat on the glass, sharp, growing as the shape presses
      const k = (cc * 3) >> 2;
      let po;
      let pi;
      if (ri8) {
        const mid = (r8 + ri8) >> 1;
        po = mid + (((r8 - mid) * k) >> 12);
        pi = mid - (((mid - ri8) * k) >> 12);
      } else {
        po = (r8 * k) >> 12;
        pi = 0;
      }
      if (po - pi > 64) {
        if (ph === 1) {
          lift();
          ph = 2;
        }
        let pr = cr + ((cr * cc) >> 14);
        let pg = cg + ((cg * cc) >> 14);
        let pb = cb + ((cb * cc) >> 14);
        if (pr > 255) pr = 255;
        if (pg > 255) pg = 255;
        if (pb > 255) pb = 255;
        layer(sx4, sy4, po, pi, l8, SIG0, st.ang[i], pr, pg, pb, w8, 256, 0);
      }
    }
  }
  if (ph === 0) ground(st, 0);
  else if (ph === 1) lift();
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) {
      let r = RB[o];
      let g = GB[o];
      let b = BB[o];
      // light that has piled up past full keeps its colour and comes down whole
      const m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m > 255) {
        const q = ((255 << 12) / m) | 0;
        r = (r * q) >> 12;
        g = (g * q) >> 12;
        b = (b * q) >> 12;
      }
      display.setPixel(x, y, r, g, b);
    }
}
