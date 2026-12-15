// ===== Patternflow pattern =====
// Title:   Snow Rollers
// Family:  snowroller
// Idea:    Wind tips small slabs of a wet top layer of snow over and rolls them on, so each one winds up the layer in front of it into a fattening roll and leaves a bare groove behind, until it grows too heavy for the wind and stops, and slowly the falling snow fills the grooves in again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: snow rollers, the rolls wind makes of a wet layer lying on a crust that will not hold it, from photographs and weather reports; original, pattern round 525; the snow is a depth field that each roll's front edge strips as it crosses it, the roll's radius grows with the volume it has wound up, and a low sun shades the field, the grooves' walls and the rolls and throws the rolls' shadows
// Round:   525
// ===============================
// @matrix 64x128
// @knobs Wet=-1..1, Rollers=0..4, Veer=-1..1, Fall=-1..1
//
// Knob 1: Wet. How wet the top layer is. At -1 it is dry powder that will not hold together: the wind streams it in streaks over a rippled field, and the slabs it tips crumble after a few LEDs; from the opening up it is too wet to blow, and wet enough to roll, and rolls grow to about six LEDs across before the wind cannot turn them; at 1 it is heavy and sticky, the rolls come out wide and grow fat and slow and the grooves they leave are broad.
// Knob 2: Rollers. How many rolls the wind keeps going at once: none at 0, where only a gust front now and then tips a few over and the old grooves fill in; five at the opening; eleven at 4.
// Knob 3: Veer. How the wind holds its direction. At -1 it blows straight down the panel and every groove is straight; at the opening it swings slowly a quarter turn either way, so the grooves bend; at 1 it wanders and gusts round, and the grooves curl and cross each other.
// Knob 4: Fall. How hard it snows. At -1 hardly at all, so the grooves stay for minutes and the field becomes a maze of them; at the opening a light fall fills a groove in a minute or so; at 1 it snows hard, a veil of flakes drifts over the field and a groove is gone in twenty seconds.
//
// The field. A layer of wet snow lies on an old crust. Where a gust is strong enough it tips a slab of the layer over, and the slab rolls on downwind: its front edge strips the layer it crosses down to the crust, the stripped snow winds onto the roll, and the roll grows fatter and a little wider as it goes, slower the heavier it gets. Its track is a groove with a pale blue floor, its wall towards the sun in blue shadow and the far wall lit. A roll stops when it is too heavy for the wind or when the wind drops for a while; it sits a few seconds, then slumps into a mound. The sun stands low at the top left and wanders a little, so every roll throws a long shadow down and to the right, and the falling snow fills the grooves in slowly. Gusts come and go on their own clocks; now and then a gust front crosses the whole field, the drift streams bright along it and a row of slabs tips over behind it at once; and now and then a snow shower drifts over, the flakes veil the field and the grooves fill fast.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 20; // ms a step
const NR = 16; // rolls at most
const NF = 36; // flakes
const LMAX = 200; // a full layer, in hundredths of an LED of depth
const WMIN = 1400; // below this the wind cannot turn a roll (Q12)
const SPAWN = 2400; // above this a gust tips a slab
const DIR0 = 16384; // the wind blows down the panel (Q16 turn)
const PREFILL = 9000; // steps at most before the panel shows
const RSTEP = 4; // rows of the field's light worked out again each step, all of it in 0.64 s
const CSTEP = 8; // rows of the cloud cover worked out again each step, all of it in 0.32 s
const CLX = 8;
const CLY = 10;
const TX = CLX << 13; // the cloud torus, Q8 LEDs, its lattice 32 LEDs apart
const TY = CLY << 13;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[(a >> 6) & 1023]; // a in Q16 of a turn
const cosq = (a) => SIN[((a >> 6) + 256) & 1023];

// the cloud lattice is bent a little, so no shadow edge runs square to the panel:
// across by up to 8 LEDs as the cloud row goes, along by up to 8 as its column goes
const WX = new Int32Array(TY >> 8);
const WY = new Int32Array(TX >> 8);
for (let k = 0; k < TY >> 8; k++)
  WX[k] = (SIN[Math.floor((k * 32) / 5) & 1023] * 1280 + SIN[(k * 16 + 300) & 1023] * 768) >> 14;
for (let k = 0; k < TX >> 8; k++)
  WY[k] = (SIN[(k * 8) & 1023] * 1280 + SIN[(k * 16 + 700) & 1023] * 768) >> 14;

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

// 1 / |(gx, gy, 200)| in Q20, by gx*gx + gy*gy in steps of 64
const INV = new Uint16Array(4096);
for (let i = 0; i < 4096; i++) INV[i] = Math.floor(16777216 / isqrt((i * 64 + 40000) << 8));
// sqrt(1 - c*c) in Q8 across a roll
const SQ1 = new Int32Array(257);
for (let c = 0; c <= 256; c++) SQ1[c] = isqrt(65536 - c * c);
// smoothstep in Q8, so the clouds have no corners
const SMO = new Int32Array(256);
for (let f = 0; f < 256; f++) SMO[f] = (f * f * (768 - 2 * f)) >> 16;
// a soft shoulder so the sunlit walls go to warm white instead of clipping
const TONE = new Uint8Array(2048);
for (let v = 0; v < 2048; v++) {
  if (v <= 192) TONE[v] = v;
  else {
    const t = v - 192;
    TONE[v] = 192 + Math.floor((63 * t) / (t + 63));
  }
}
// the sun's and the sky's colour on the layer left over the crust: where it is stripped the crust shows, bluer and darker
const TSR = new Int32Array(256);
const TSG = new Int32Array(256);
const TSB = new Int32Array(256);
const TKR = new Int32Array(256);
const TKG = new Int32Array(256);
const TKB = new Int32Array(256);
for (let l = 0; l < 256; l++) {
  let tr = 256;
  let tg = 256;
  let tb = 256;
  if (l < 60) {
    const m = ((l * 256) / 60) | 0;
    tr = 64 + ((m * 192) >> 8);
    tg = 104 + ((m * 152) >> 8);
    tb = 180 + ((m * 76) >> 8);
  }
  TSR[l] = (350 * tr) >> 8;
  TSG[l] = (298 * tg) >> 8;
  TSB[l] = (180 * tb) >> 8;
  TKR[l] = (40 * tr) >> 8;
  TKG[l] = (56 * tg) >> 8;
  TKB[l] = (100 * tb) >> 8;
}
// streak tables for the drift, from a fixed sequence so every panel has the same
const ST1 = new Uint8Array(64);
const ST2 = new Uint8Array(256);
const END = new Int32Array(64);
{
  let s = 2463534242;
  const nx = () => {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    return s;
  };
  const a = new Int32Array(64);
  for (let i = 0; i < 64; i++) a[i] = nx() & 255;
  for (let i = 0; i < 64; i++) {
    const v = (a[(i + 63) & 63] + 2 * a[i] + a[(i + 1) & 63]) >> 2;
    ST1[i] = v > 150 ? (v - 150) * 2 : 0;
  }
  const b = new Int32Array(256);
  for (let i = 0; i < 256; i++) b[i] = nx() & 255;
  for (let k = 0; k < 3; k++) {
    const c = new Int32Array(256);
    for (let i = 0; i < 256; i++) c[i] = (b[(i + 255) & 255] + 2 * b[i] + b[(i + 1) & 255]) >> 2;
    for (let i = 0; i < 256; i++) b[i] = c[i];
  }
  for (let i = 0; i < 256; i++) ST2[i] = b[i] > 128 ? (b[i] - 128) * 2 > 255 ? 255 : (b[i] - 128) * 2 : 0;
  for (let i = 0; i < 64; i++) END[i] = (nx() & 127) - 64;
}
// the streaks blended out to a quarter and a sixteenth of a step, so a frame looks each up once
const S1T = new Uint8Array(4096);
const S2T = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  const f1 = (i & 63) << 2;
  S1T[i] = (ST1[i >> 6] * (256 - f1) + ST1[((i >> 6) + 1) & 63] * f1) >> 8;
  const f2 = (i & 15) << 4;
  S2T[i] = (ST2[i >> 4] * (256 - f2) + ST2[((i >> 4) + 1) & 255] * f2) >> 8;
}

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rmod = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const wrap16 = (a) => ((a + 32768) & 65535) - 32768;

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 8192,
    k3s: 0,
    k4s: 245,
    Lc: new Uint8Array(N), // the layer as it stood when the cell was last touched
    Gc: new Uint16Array(N), // the snowfall count then
    SH: new Uint8Array(N), // this frame's roll shadows
    // the field's light, a few rows of it worked out again each step
    // eight bytes an LED, column by column: the sun's light in red, green and blue at half scale, the
    // groove's own shadow at half scale with the top bit set where the snow is deep enough to drift,
    // the sky's light in red, green and blue, the cloud cover
    FC: new Uint8Array(N * 8),
    FA: new Uint8Array(N), // this frame's flakes
    HBS: new Int16Array((RSTEP + 4) * W), // the height of the rows being worked out
    cref: 0,
    ref: 0,
    // the sun as the last step saw it
    sx: 0,
    sy: 0,
    sz: 0,
    ca: 0,
    sa: 0,
    ce: 1,
    se: 1,
    rise: 0,
    tamp: 128,
    ofx: new Int32Array(3),
    ofy: new Int32Array(3),
    kn: { rmax: 0, len0: 0, grow: 0, fr: 0, vk: 0, n: 0, va: 0, vf: 0, wob: 0, fall: 0 },
    T: new Int8Array(N), // the fresh surface's undulation
    G: 0, // snow fallen since the start, Q8 of a hundredth of an LED
    norm: 0,
    // rolls: 0 off, 1 tipping, 2 rolling, 3 resting, 4 slumping
    ron: new Uint8Array(NR),
    rx: new Int32Array(NR),
    ry: new Int32Array(NR),
    rdir: new Int32Array(NR),
    rr: new Int32Array(NR),
    rr2: new Int32Array(NR),
    rlen: new Int32Array(NR),
    rphi: new Int32Array(NR),
    rt: new Int32Array(NR),
    rmax: new Int32Array(NR),
    roff: new Int32Array(NR),
    rstill: new Int32Array(NR),
    rj: new Int32Array(NR),
    rrush: new Uint8Array(NR),
    // flakes
    fx: new Int32Array(NF),
    fy: new Int32Array(NF),
    fage: new Int32Array(NF),
    flife: new Int32Array(NF),
    // clouds: a lattice of 8 x 10 points 32 LEDs apart on a torus, carried along by the wind
    CL: new Uint8Array(CLX * CLY),
    cox: 0,
    coy: 0,
    rowI: new Int32Array(H),
    rowF: new Int32Array(H),
    // wind
    ph1: 0,
    ph2: 0,
    ph3: 0,
    pv1: 0,
    pv2: 0,
    wd: 0,
    wdir: DIR0,
    gA: 0,
    gT: 0,
    gR: 1,
    gHo: 0,
    gF: 1,
    gDir: 0,
    nextGust: 0,
    nextSpawn: 0,
    rushOn: false,
    rushS: 0,
    rushN: 0,
    nextRush: 0,
    drift: 0,
    // shower
    shT: 0,
    shDur: 0,
    shI: 0,
    nextShower: 0,
    // sun
    ps1: 0,
    ps2: 0,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // the fresh surface: soft value noise on a 9 x 17 lattice of 8 LEDs
  const lat = new Int32Array(9 * 17);
  for (let i = 0; i < 9 * 17; i++) lat[i] = rmod(25) - 12;
  for (let y = 0; y < H; y++) {
    const gy = y >> 3;
    const fy = y & 7;
    for (let x = 0; x < W; x++) {
      const gx = x >> 3;
      const fx = x & 7;
      const a = lat[gy * 9 + gx];
      const b = lat[gy * 9 + gx + 1];
      const c = lat[(gy + 1) * 9 + gx];
      const d = lat[(gy + 1) * 9 + gx + 1];
      const top = a * (8 - fx) + b * fx;
      const bot = c * (8 - fx) + d * fx;
      st.T[y * W + x] = (top * (8 - fy) + bot * fy) >> 6;
    }
  }
  for (let i = 0; i < N; i++) {
    st.Lc[i] = LMAX;
    st.Gc[i] = 0;
  }
  st.ph1 = rmod(65536);
  st.ph2 = rmod(65536);
  st.ph3 = rmod(65536);
  st.pv1 = rmod(65536);
  st.pv2 = rmod(65536);
  st.ps1 = rmod(65536);
  st.ps2 = rmod(65536);
  st.nextGust = 1000 + rmod(3000);
  st.nextRush = 40000 + rmod(40000);
  st.nextShower = 70000 + rmod(90000);
  st.drift = rmod(65536);
  for (let i = 0; i < CLX * CLY; i++) st.CL[i] = rmod(256);
  st.built = true;
}

// the layer at a cell now: what it held when last touched, plus what has fallen since, up to a full layer
function layer(st, p) {
  const l = st.Lc[p];
  if (l >= LMAX) return l;
  const d = ((st.G >>> 8) - st.Gc[p]) & 65535;
  const v = l + d;
  return v > LMAX ? LMAX : v;
}
// bring a cell's count up to now before it is changed
function touch(st, p) {
  const v = layer(st, p);
  st.Lc[p] = v;
  st.Gc[p] = (st.G >>> 8) & 65535;
  return v;
}

function knobs(st) {
  const wet = st.k1s;
  const k3 = st.k3s;
  const k4 = st.k4s;
  const kn = st.kn;
  kn.rmax = wet < 0 ? 768 + ((wet * 360) >> 12) : 768 + ((wet * 400) >> 12);
  kn.len0 = wet < 0 ? 1536 + ((wet * 512) >> 12) : 1536 + ((wet * 512) >> 12);
  kn.grow = 90 + ((wet * 40) >> 12);
  kn.fr = 244 + ((wet * 10) >> 12);
  kn.vk = 80 - ((wet * 20) >> 12);
  kn.n = (st.k2s * 11) >> 14;
  kn.va = k3 <= 0 ? 5000 + ((k3 * 4600) >> 12) : 5000 + ((k3 * 10000) >> 12);
  kn.vf = k3 <= 0 ? 0 : (k3 * 6000) >> 12;
  kn.wob = 30 + (((k3 + 4096) * 70) >> 13);
  kn.fall = k4 < 0 ? 13 + ((k4 * 9) >> 12) : 13 + ((k4 * 40) >> 12);
  return kn;
}

function spawnAt(st, k, x, y, kn) {
  st.ron[k] = 1;
  st.rx[k] = x;
  st.ry[k] = y;
  st.roff[k] = rmod(3001) - 1500;
  st.rdir[k] = (st.wdir + st.roff[k]) & 65535;
  const r0 = 330 + rmod(90);
  st.rr[k] = r0;
  st.rr2[k] = (r0 * r0) >> 8;
  st.rlen[k] = (kn.len0 * (192 + rmod(129))) >> 8;
  st.rphi[k] = rmod(65536);
  st.rt[k] = 0;
  st.rmax[k] = (kn.rmax * (208 + rmod(97))) >> 8;
  st.rstill[k] = 0;
  st.rj[k] = rmod(64);
  st.rrush[k] = 0;
  // the slab it was: a patch of the layer goes with it
  const cx = x >> 8;
  const cy = y >> 8;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = cx + dx;
      const py = cy + dy;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const p = py * W + px;
      const v = touch(st, p);
      st.Lc[p] = (v * 64) >> 8;
    }
  }
}

function freeSlot(st) {
  for (let k = 0; k < NR; k++) if (st.ron[k] === 0) return k;
  return -1;
}

// a cell that still holds a good layer, tried a few times
function pickCell(st, upwind) {
  let best = -1;
  let bv = -1;
  for (let t = 0; t < 6; t++) {
    const x = 2 + rmod(W - 4);
    let y = 2 + rmod(H - 4);
    if (upwind && t < 4) y = 2 + rmod((H * 5) >> 3);
    const v = layer(st, y * W + x);
    if (v > bv) {
      bv = v;
      best = y * W + x;
    }
  }
  return bv >= 150 ? best : -1;
}

function rollStep(st, k, kn) {
  const on = st.ron[k];
  if (on === 1) {
    st.rt[k] += STEP;
    if (st.rt[k] >= 300) {
      st.ron[k] = 2;
      st.rt[k] = 0;
    }
    return;
  }
  if (on === 3) {
    st.rt[k] -= STEP;
    if (st.rt[k] <= 0) {
      st.ron[k] = 4;
      st.rt[k] = st.rmax[k] < 560 ? 600 : 1800;
      st.rr2[k] = st.rt[k]; // the slump's length, kept
    }
    return;
  }
  if (on === 4) {
    st.rt[k] -= STEP;
    if (st.rt[k] <= 0) {
      // it settles into a mound
      const r = st.rr[k];
      const cx = st.rx[k];
      const cy = st.ry[k];
      const R = (r + 256) >> 8;
      const rq = (r + 256) * (r + 256);
      for (let dy = -R - 1; dy <= R + 1; dy++) {
        for (let dx = -R - 1; dx <= R + 1; dx++) {
          const px = (cx >> 8) + dx;
          const py = (cy >> 8) + dy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const qx = (px << 8) + 128 - cx;
          const qy = (py << 8) + 128 - cy;
          const d2 = qx * qx + qy * qy;
          if (d2 >= rq) continue;
          const p = py * W + px;
          const v = touch(st, p);
          const add = ((rq - d2) >> 8) * 34 / ((rq >> 8) + 1) | 0;
          const nv = v + add;
          st.Lc[p] = nv > 250 ? 250 : nv;
        }
      }
      st.ron[k] = 0;
    }
    return;
  }
  // rolling
  const r = st.rr[k];
  const dlt = wrap16(((st.wdir + st.roff[k]) & 65535) - st.rdir[k]);
  st.rdir[k] = (st.rdir[k] + ((dlt * STEP) / 900 | 0) + (((rmod(201) - 100) * kn.wob) >> 6)) & 65535;
  const cs = cosq(st.rdir[k]);
  const sn = sinq(st.rdir[k]);
  let ds = 0;
  if (st.wd > WMIN) ds = ((st.wd - WMIN) * kn.vk) / ((r + 512) * 4) | 0;
  if (ds <= 1) {
    st.rstill[k] += STEP;
    if (st.rstill[k] > 2500) {
      st.ron[k] = 3;
      st.rt[k] = 3000 + rmod(6000);
    }
    return;
  }
  st.rstill[k] = 0;
  st.rx[k] += (cs * ds) >> 14;
  st.ry[k] += (sn * ds) >> 14;
  const x = st.rx[k];
  const y = st.ry[k];
  const hl = st.rlen[k] >> 1;
  // the front half of the roll strips the layer under it down to what the crust keeps; a cell
  // already stripped gives nothing, so a roll that turns on the spot cannot miss a cell
  const capF = (LMAX * (256 - kn.fr)) >> 8;
  const ext = ((r > hl + 128 ? r : hl + 128) + 256) >> 8;
  const bx = x >> 8;
  const by = y >> 8;
  let got = 0;
  for (let py = by - ext; py <= by + ext; py++) {
    if (py < 0 || py >= H) continue;
    for (let px = bx - ext; px <= bx + ext; px++) {
      if (px < 0 || px >= W) continue;
      const qx = (px << 8) + 128 - x;
      const qy = (py << 8) + 128 - y;
      const u = (qx * cs + qy * sn) >> 14;
      if (u <= 0 || u > r) continue;
      let w = (qy * cs - qx * sn) >> 14;
      if (w < 0) w = -w;
      if (w >= hl + 128) continue;
      let cap = capF;
      if (w > hl - 128) cap += ((LMAX - capF) * (w - hl + 128)) >> 8;
      const p = py * W + px;
      const v = layer(st, p);
      if (v > cap) {
        st.Lc[p] = cap;
        st.Gc[p] = (st.G >>> 8) & 65535;
        got += v - cap;
      }
    }
  }
  // what it wound up makes it fatter and a little wider
  st.rr2[k] += ((got * kn.grow) / st.rlen[k]) | 0;
  st.rr[k] = isqrt(st.rr2[k] << 8);
  st.rlen[k] += (got * 20) >> 12;
  st.rphi[k] = (st.rphi[k] + ((ds * 10430) / st.rr[k] | 0)) & 65535;
  const out = st.rr[k] + hl + 1024;
  if (x < -out || y < -out || x > (W << 8) + out || y > (H << 8) + out) {
    st.ron[k] = 0;
    return;
  }
  if (st.rr[k] >= st.rmax[k]) {
    st.ron[k] = 3;
    st.rt[k] = st.rmax[k] < 560 ? 300 : 3000 + rmod(6000);
  }
}

function step(st) {
  st.now += STEP;
  const kn = knobs(st);
  const now = st.now;
  // the wind: three slow swells under it, gusts on their own clock
  st.ph1 = (st.ph1 + 37) & 65535;
  st.ph2 = (st.ph2 + 23) & 65535;
  st.ph3 = (st.ph3 + 59) & 65535;
  let wb = 2300 + ((sinq(st.ph1) * 700) >> 14) + ((sinq(st.ph2) * 450) >> 14) + ((sinq(st.ph3) * 300) >> 14);
  if (st.gA === 0 && now >= st.nextGust) {
    st.gA = 600 + rmod(1500);
    st.gR = 500 + rmod(400);
    st.gHo = 800 + rmod(2400);
    st.gF = 1500 + rmod(1500);
    st.gT = 0;
    st.gDir = rmod(6001) - 3000;
  }
  let ge = 0;
  if (st.gA > 0) {
    st.gT += STEP;
    const t = st.gT;
    if (t < st.gR) ge = ((t << 12) / st.gR) | 0;
    else if (t < st.gR + st.gHo) ge = 4096;
    else if (t < st.gR + st.gHo + st.gF) ge = 4096 - ((((t - st.gR - st.gHo) << 12) / st.gF) | 0);
    else {
      st.gA = 0;
      st.nextGust = now + 3000 + rmod(8000);
    }
  }
  wb += (st.gA * ge) >> 12;
  // a gust front now and then crosses the whole field
  if (!st.rushOn && now >= st.nextRush) {
    st.rushOn = true;
    st.rushS = -100 << 8;
    st.rushN = 3 + (kn.n >> 1);
  }
  let re = 0;
  if (st.rushOn) {
    st.rushS += 154; // thirty LEDs a second, Q8
    re = 4096;
    if (st.rushS > 110 << 8) {
      st.rushOn = false;
      st.nextRush = now + 70000 + rmod(60000);
    }
    wb += 1400;
  }
  st.wd = wb;
  st.pv1 = (st.pv1 + 19) & 65535;
  st.pv2 = (st.pv2 + 71) & 65535;
  const veer = ((sinq(st.pv1) * kn.va) >> 14) + ((sinq(st.pv2) * kn.vf) >> 14);
  st.wdir = (DIR0 + veer + ((st.gDir * ge) >> 12)) & 65535;
  st.drift = (st.drift + 6 + (st.wd >> 9)) & 65535;
  // snow
  if (st.shDur === 0 && now >= st.nextShower) {
    st.shDur = 14000 + rmod(16000);
    st.shT = 0;
  }
  if (st.shDur > 0) {
    st.shT += STEP;
    const t = st.shT;
    if (t < 3000) st.shI = ((t << 12) / 3000) | 0;
    else if (t < st.shDur - 4000) st.shI = 4096;
    else if (t < st.shDur) st.shI = (((st.shDur - t) << 12) / 4000) | 0;
    else {
      st.shI = 0;
      st.shDur = 0;
      st.nextShower = now + 100000 + rmod(120000);
    }
  }
  const fall = kn.fall + ((kn.fall * 3 * st.shI) >> 12);
  st.G = (st.G + fall) >>> 0;
  // keep every cell's count close to now; old mounds settle
  for (let i = 0; i < 64; i++) {
    const p = (st.norm + i) & (N - 1);
    const l = st.Lc[p];
    if (l > LMAX) {
      st.Lc[p] = l - 1;
      st.Gc[p] = (st.G >>> 8) & 65535;
    } else touch(st, p);
  }
  st.norm = (st.norm + 64) & (N - 1);
  // rolls
  for (let k = 0; k < NR; k++) if (st.ron[k] !== 0) rollStep(st, k, kn);
  let going = 0;
  for (let k = 0; k < NR; k++) if ((st.ron[k] === 1 || st.ron[k] === 2) && st.rrush[k] === 0) going++;
  if (going < kn.n && st.wd > SPAWN && now >= st.nextSpawn) {
    const k = freeSlot(st);
    if (k >= 0) {
      const p = pickCell(st, true);
      if (p >= 0) spawnAt(st, k, ((p & (W - 1)) << 8) + 128, ((p >> 6) << 8) + 128, kn);
    }
    st.nextSpawn = now + 200 + rmod(1000);
  }
  if (re > 0 && st.rushN > 0 && rmod(8) === 0) {
    // a slab tips over where the front is
    const k = freeSlot(st);
    if (k >= 0) {
      const cs = cosq(st.wdir);
      const sn = sinq(st.wdir);
      const along = rmod(140 << 8) - (70 << 8);
      const x = (32 << 8) + ((cs * st.rushS) >> 14) - ((sn * along) >> 14);
      const y = (64 << 8) + ((sn * st.rushS) >> 14) + ((cs * along) >> 14);
      if (x > 512 && y > 512 && x < (W << 8) - 512 && y < (H << 8) - 512) {
        const p = (y >> 8) * W + (x >> 8);
        if (layer(st, p) >= 150) {
          spawnAt(st, k, x, y, kn);
          st.rrush[k] = 1;
          st.rushN--;
        }
      }
    }
  }
  // flakes in a shower
  for (let f = 0; f < NF; f++) {
    if (st.flife[f] > 0) {
      st.fage[f] += STEP;
      st.fx[f] += (cosq(st.wdir) * (40 + (st.wd >> 6))) >> 14;
      st.fy[f] += (sinq(st.wdir) * (40 + (st.wd >> 6))) >> 14;
      if (st.fage[f] >= st.flife[f]) st.flife[f] = 0;
    } else if (st.shI > 1024 && rmod(4096) < st.shI >> 4) {
      st.fx[f] = rmod(W << 8);
      st.fy[f] = rmod(H << 8);
      st.fage[f] = 0;
      st.flife[f] = 900 + rmod(1400);
    }
  }
  // clouds go over with the wind; a lattice point out of sight is given a new value
  const cv = 12 + (st.wd >> 8);
  st.cox += (cosq(st.wdir) * cv) >> 14;
  st.coy += (sinq(st.wdir) * cv) >> 14;
  if (st.cox < 0) st.cox += TX;
  if (st.cox >= TX) st.cox -= TX;
  if (st.coy < 0) st.coy += TY;
  if (st.coy >= TY) st.coy -= TY;
  {
    let c0 = TX - st.cox;
    if (c0 >= TX) c0 -= TX;
    c0 >>= 13;
    let r0 = TY - st.coy;
    if (r0 >= TY) r0 -= TY;
    r0 >>= 13;
    for (let t = 0; t < 4; t++) {
      const i = rmod(CLX * CLY);
      const cx = i % CLX;
      const cy = (i / CLX) | 0;
      if (((cx - c0 + 1 + CLX) % CLX) > 5 || ((cy - r0 + 1 + CLY) % CLY) > 7) st.CL[i] = rmod(256);
    }
  }
  // the sun wanders a little round the top left
  st.ps1 = (st.ps1 + 5) & 65535;
  st.ps2 = (st.ps2 + 3) & 65535;
  // the light is worked out a few rows a step, so it keeps up however often the panel is drawn
  if (st.filled) {
    light(st);
    refresh(st, st.ref, RSTEP);
    st.ref = (st.ref + RSTEP) & (H - 1);
    clouds(st, st.cref, CSTEP);
    st.cref = (st.cref + CSTEP) & (H - 1);
  }
}

// the sun: azimuth round the top left, elevation about 30 degrees
function light(st) {
  const az = (40960 + ((sinq(st.ps1) * 3600) >> 14) + ((sinq(st.ps2) * 1800) >> 14)) & 65535;
  const el = 5460 + ((sinq((st.ps1 * 3) & 65535) * 400) >> 14);
  const ca = cosq(az);
  const sa = sinq(az);
  const ce = cosq(el);
  const se = sinq(el);
  st.ca = ca;
  st.sa = sa;
  st.ce = ce;
  st.se = se;
  st.sx = (ca * ce) >> 20; // Q8
  st.sy = (sa * ce) >> 20;
  st.sz = se >> 6;
  st.rise = ((100 * se) / ce) | 0; // hundredths of an LED of height per LED towards the sun
  for (let k = 1; k <= 2; k++) {
    st.ofx[k] = (k * ca + 8192) >> 14;
    st.ofy[k] = (k * sa + 8192) >> 14;
  }
  st.tamp = 128 - ((st.k1s * 96) >> 12);
}

// the cloud cover for rows y0 .. y0 + n - 1
function clouds(st, y0, n) {
  const CL = st.CL;
  const FC = st.FC;
  for (let y = y0; y < y0 + n; y++) {
    let uy = (y << 8) - st.coy + TY;
    if (uy >= TY) uy -= TY;
    const wx = WX[uy >> 8];
    for (let x = 0; x < W; x++) {
      let ux = (x << 8) - st.cox + TX;
      if (ux >= TX) ux -= TX;
      let vx = ux + wx;
      if (vx < 0) vx += TX;
      else if (vx >= TX) vx -= TX;
      let vy = uy + WY[ux >> 8];
      if (vy < 0) vy += TY;
      else if (vy >= TY) vy -= TY;
      const ci = vx >> 13;
      const cj = ci === CLX - 1 ? 0 : ci + 1;
      const fx = SMO[(vx >> 5) & 255];
      const r0 = (vy >> 13) * CLX;
      const r1 = r0 === (CLY - 1) * CLX ? 0 : r0 + CLX;
      const fy = SMO[(vy >> 5) & 255];
      const a = CL[r0 + ci] * (256 - fy) + CL[r1 + ci] * fy;
      const b = CL[r0 + cj] * (256 - fy) + CL[r1 + cj] * fy;
      let cl = ((a + (((b - a) * fx) >> 8)) >> 8) - 130;
      cl = cl <= 0 ? 0 : cl >= 100 ? 150 : (cl * 3) >> 1;
      FC[((x * H + y) << 3) + 7] = cl;
    }
  }
}

// the panel as it stood when it came on: rolls already going, grooves behind them
function prefill(st) {
  for (let k = 0; k < PREFILL; k++) {
    step(st);
    if (st.now >= 90000 && st.shI === 0) {
      let going = 0;
      for (let j = 0; j < NR; j++) if (st.ron[j] === 2) going++;
      const want = knobs(st).n < 3 ? knobs(st).n : 3;
      if (going >= want) break;
    }
  }
  light(st);
  for (let y0 = 0; y0 < H; y0 += RSTEP) refresh(st, y0, RSTEP);
  clouds(st, 0, H);
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// the field's light for rows y0 .. y0 + n - 1, from the layer as it stands
function refresh(st, y0, n) {
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const rise = st.rise;
  const tamp = st.tamp;
  const HBS = st.HBS;
  const FC = st.FC;
  const T = st.T;
  const ofx = st.ofx;
  const ofy = st.ofy;
  const g8 = (st.G >>> 8) & 65535;
  const ys = y0 - 2 < 0 ? 0 : y0 - 2;
  const ye = y0 + n + 1 > H ? H : y0 + n + 1;
  for (let yy = ys; yy < ye; yy++) {
    const o = (yy - y0 + 2) * W;
    for (let x = 0; x < W; x++) {
      const p = yy * W + x;
      const l = st.Lc[p];
      let v = l;
      if (l < LMAX) {
        v = l + ((g8 - st.Gc[p]) & 65535);
        if (v > LMAX) v = LMAX;
      }
      HBS[o + x] = v + ((T[p] * tamp) >> 7);
    }
  }
  for (let y = y0; y < y0 + n; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < H - 1 ? y + 1 : H - 1;
    const rc = (y - y0 + 2) * W;
    const rm = (ym - y0 + 2) * W;
    const rp = (yp - y0 + 2) * W;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const h = HBS[rc + x];
      // the layer is shallow: its full depth stands half an LED
      const gx = (HBS[rc + (x < W - 1 ? x + 1 : x)] - HBS[rc + (x > 0 ? x - 1 : 0)]) >> 1;
      const gy = (HBS[rp + x] - HBS[rm + x]) >> 1;
      let g2 = gx * gx + gy * gy;
      g2 >>= 6;
      if (g2 > 4095) g2 = 4095;
      const inv = INV[g2];
      let li = ((-gx * sx - gy * sy + 200 * sz) * inv) >> 20;
      if (li < 0) li = 0;
      if (li > 255) li = 255;
      const nz = (200 * inv) >> 12;
      let sky = 110 + ((nz * 146) >> 8);
      if (sky > 255) sky = 255;
      // the groove's own shadow: is anything towards the sun higher than the line to it? Two LEDs
      // is as far as it can reach, since the layer is never two LEDs' rise deep
      let occ = 0;
      for (let k = 1; k <= 2; k++) {
        const qx = x + ofx[k];
        const qy = y + ofy[k];
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) break;
        const o = ((HBS[(qy - y0 + 2) * W + qx] - h) >> 1) - k * rise;
        if (o > occ) occ = o;
      }
      let os = occ * 8;
      if (os > 235) os = 235;
      let l = h - ((T[p] * tamp) >> 7);
      if (l < 0) l = 0;
      if (l > 255) l = 255;
      const q = (x * H + y) << 3;
      FC[q] = (li * TSR[l]) >> 9;
      FC[q + 1] = (li * TSG[l]) >> 9;
      FC[q + 2] = (li * TSB[l]) >> 9;
      FC[q + 3] = (os >> 1) | (l > 90 ? 128 : 0);
      FC[q + 4] = (sky * TKR[l]) >> 8;
      FC[q + 5] = (sky * TKG[l]) >> 8;
      FC[q + 6] = (sky * TKB[l]) >> 8;
    }
  }
}

// one LED of the field this frame: its cached light under the moving clouds, roll shadows and drift
let FR = 0;
let FG = 0;
let FB = 0;
let FCL = 0;
let dS = 0;
let dWC = 0;
let dWS = 0;
let dRush = 0;
function field(st, p, x, y) {
  const FC = st.FC;
  const q = (x * H + y) << 3;
  const s = st.SH[p];
  const f3 = FC[q + 3];
  const o = (f3 & 127) << 1;
  const shd = o > s ? o : s;
  const cl = FC[q + 7];
  FCL = cl;
  const att = ((256 - shd) * (256 - cl)) >> 8;
  let r = ((FC[q] * att) >> 7) + FC[q + 4];
  let g = ((FC[q + 1] * att) >> 7) + FC[q + 5];
  let b = ((FC[q + 2] * att) >> 7) + FC[q + 6];
  // drift streaming over the snow
  if (f3 & 128) {
    const al = x * dWC + y * dWS; // Q8 along the wind
    if (dS > 0) {
      const ac = y * dWC - x * dWS; // across
      const s1 = S1T[(ac >> 2) & 4095]; // a step an LED across, four along
      if (s1 > 0) {
        const s2 = S2T[(((al >> 3) - st.drift) >> 3) & 4095];
        let q = (s1 * s2) >> 8;
        let d = dS;
        const fd = al - dRush;
        if (fd > -2048 && fd < 2048) d += 90;
        q = (q * d) >> 8;
        r += q;
        g += q;
        b += q;
      }
    } else if (st.rushOn) {
      const fd = al - dRush;
      if (fd > -2048 && fd < 2048) {
        r += 10;
        g += 10;
        b += 10;
      }
    }
  }
  const shI = st.shI;
  if (shI > 0) {
    const hz = (shI * 90) >> 12;
    r += ((200 - r) * hz) >> 8;
    g += ((206 - g) * hz) >> 8;
    b += ((218 - b) * hz) >> 8;
  }
  FR = r;
  FG = g;
  FB = b;
}

function put(display, st, p, x, y, r, g, b, flk) {
  if (flk) {
    const a = st.FA[p];
    if (a > 0) {
      r += ((250 - r) * a) >> 8;
      g += ((252 - g) * a) >> 8;
      b += ((255 - b) * a) >> 8;
    }
  }
  // nothing here is ever below 0 or above 1215: each blend stays between two colours that are not
  display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const SH = st.SH;
  const wet = st.k1s;
  const ca = st.ca;
  const sa = st.sa;
  const ce = st.ce;
  const se = st.se;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  SH.fill(0);
  // the rolls' shadows, each a hexagon: its footprint swept away from the sun
  const mx = -sa >> 6; // Q8 unit across the sun's direction
  const my = ca >> 6;
  for (let k = 0; k < NR; k++) {
    const on = st.ron[k];
    if (on === 0) continue;
    let r = st.rr[k];
    const hl = st.rlen[k] >> 1;
    if (on === 4) {
      const f = ((st.rt[k] << 8) / st.rr2[k]) | 0;
      r = (r * (64 + ((f * 192) >> 8))) >> 8;
    }
    const cs = cosq(st.rdir[k]);
    const sn = sinq(st.rdir[k]);
    const vl = ((r * ce) / se) | 0; // the shadow's length, Q8
    const vx = -((ca * vl) >> 14);
    const vy = -((sa * vl) >> 14);
    const ccx = st.rx[k] + (vx >> 1);
    const ccy = st.ry[k] + (vy >> 1);
    const vu = (vx * cs + vy * sn) >> 14;
    const vw = (vy * cs - vx * sn) >> 14;
    const h1 = r + ((vu < 0 ? -vu : vu) >> 1);
    const h2 = hl + ((vw < 0 ? -vw : vw) >> 1);
    // the third slab, across the sweep
    const mdu = (mx * cs + my * sn) >> 14;
    const mdw = (my * cs - mx * sn) >> 14;
    const h3 = (((mdu < 0 ? -mdu : mdu) * r) >> 8) + (((mdw < 0 ? -mdw : mdw) * hl) >> 8);
    const ext = ((h1 > h2 ? h1 : h2) + ((vl >> 1) > 0 ? vl >> 1 : 0)) >> 8;
    const bx = ccx >> 8;
    const by = ccy >> 8;
    for (let py = by - ext - 1; py <= by + ext + 1; py++) {
      if (py < 0 || py >= H) continue;
      for (let px = bx - ext - 1; px <= bx + ext + 1; px++) {
        if (px < 0 || px >= W) continue;
        const qx = (px << 8) + 128 - ccx;
        const qy = (py << 8) + 128 - ccy;
        let u = (qx * cs + qy * sn) >> 14;
        let w = (qy * cs - qx * sn) >> 14;
        let m = (qx * mx + qy * my) >> 8;
        if (u < 0) u = -u;
        if (w < 0) w = -w;
        if (m < 0) m = -m;
        let e = h1 - u;
        if (h2 - w < e) e = h2 - w;
        if (h3 - m < e) e = h3 - m;
        e += 128;
        if (e <= 0) continue;
        const a = e >= 256 ? 210 : (e * 210) >> 8;
        const p = py * W + px;
        if (a > SH[p]) SH[p] = a;
      }
    }
  }
  // flakes in a shower
  const flk = st.shI > 0;
  if (flk) {
    const FA = st.FA;
    FA.fill(0);
    for (let f = 0; f < NF; f++) {
      if (st.flife[f] <= 0) continue;
      const t = st.fage[f];
      let a = t < 300 ? ((t * 256) / 300) | 0 : st.flife[f] - t < 300 ? (((st.flife[f] - t) * 256) / 300) | 0 : 256;
      a = (a * st.shI) >> 12;
      const fx = st.fx[f];
      const fy = st.fy[f];
      const x0 = (fx - 128) >> 8;
      const y0 = (fy - 128) >> 8;
      const ax = (fx - 128) & 255;
      const ay = (fy - 128) & 255;
      for (let dy = 0; dy < 2; dy++) {
        const py = (y0 + dy) & (H - 1);
        const wy = dy === 0 ? 256 - ay : ay;
        for (let dx = 0; dx < 2; dx++) {
          const px = (x0 + dx) & (W - 1);
          const wx = dx === 0 ? 256 - ax : ax;
          const ww = (((wx * wy) >> 8) * a) >> 8;
          const p = py * W + px;
          const v = FA[p] + (((256 - FA[p]) * ww) >> 8);
          FA[p] = v > 255 ? 255 : v;
        }
      }
    }
  }
  // the drift streams along the wind, where the snow is dry enough to blow
  dWC = cosq(st.wdir) >> 6; // Q8
  dWS = sinq(st.wdir) >> 6;
  let dstr = (st.wd - 1800) >> 3;
  if (dstr < 0) dstr = 0;
  dS = wet < 0 ? (dstr * ((-wet * 280) >> 12)) >> 8 : 0;
  dRush = st.rushOn ? st.rushS : -100000;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      field(st, p, x, y);
      put(display, st, p, x, y, FR, FG, FB, flk);
    }
  }
  // the rolls over the field
  const sunR = 350;
  const sunG = 298;
  const sunB = 180;
  const skyR = 40;
  const skyG = 56;
  const skyB = 100;
  for (let k = 0; k < NR; k++) {
    const on = st.ron[k];
    if (on === 0) continue;
    let r = st.rr[k];
    const hl = st.rlen[k] >> 1;
    if (on === 1) {
      const f = ((st.rt[k] << 8) / 300) | 0;
      r = (r * (128 + (f >> 1))) >> 8;
    }
    if (on === 4) {
      const f = ((st.rt[k] << 8) / st.rr2[k]) | 0;
      r = (r * (64 + ((f * 192) >> 8))) >> 8;
    }
    const cs = cosq(st.rdir[k]);
    const sn = sinq(st.rdir[k]);
    const ds8 = (cs * sx + sn * sy) >> 14; // the sun along the roll's heading, Q8
    const cph = cosq(st.rphi[k]);
    const sph = sinq(st.rphi[k]);
    const seam = (r * sph) >> 14; // where the outer wrap ends, across the roll
    const ext = ((r > hl ? r : hl) >> 8) + 2;
    const bx = st.rx[k] >> 8;
    const by = st.ry[k] >> 8;
    const j = st.rj[k];
    for (let py = by - ext; py <= by + ext; py++) {
      if (py < 0 || py >= H) continue;
      for (let px = bx - ext; px <= bx + ext; px++) {
        if (px < 0 || px >= W) continue;
        const qx = (px << 8) + 128 - st.rx[k];
        const qy = (py << 8) + 128 - st.ry[k];
        const u = (qx * cs + qy * sn) >> 14;
        let w = (qy * cs - qx * sn) >> 14;
        const au = u < 0 ? -u : u;
        if (au >= r + 128) continue;
        if (w < 0) w = -w;
        // ragged ends
        const he = hl + END[(j + ((u + 4096) >> 8)) & 63] - ((((au * au) / (r + 1)) | 0) >> 3);
        if (w >= he + 128) continue;
        let cov = r + 128 - au;
        if (he + 128 - w < cov) cov = he + 128 - w;
        if (cov > 256) cov = 256;
        let c = ((u << 8) / (r + 1)) | 0;
        if (c > 256) c = 256;
        if (c < -256) c = -256;
        const nzc = SQ1[c < 0 ? -c : c];
        let li = ((c * ds8) >> 8) + ((nzc * sz) >> 8);
        if (li < 0) li = 0;
        // the outer wrap's edge, where it is on top
        if (cph > 0) {
          const dd = u - seam;
          if (dd > -160 && dd < 160) li = (li * (150 + ((((dd < 0 ? -dd : dd) * 106) / 160) | 0))) >> 8;
        }
        // the ends are rough and in their own shade
        if (w > he - 256) {
          const e = ((he - w) * 76) >> 8;
          li = (li * (180 + (e > 0 ? e : 0))) >> 8;
        }
        const sky = 96 + ((nzc * 150) >> 8);
        const p = py * W + px;
        field(st, p, px, py);
        li = (li * (256 - FCL)) >> 8;
        const rr = ((li * sunR + sky * skyR) >> 8) + 6;
        const gg = ((li * sunG + sky * skyG) >> 8) + 6;
        const bb = ((li * sunB + sky * skyB) >> 8) + 6;
        put(display, st, p, px, py, FR + (((rr - FR) * cov) >> 8), FG + (((gg - FG) * cov) >> 8), FB + (((bb - FB) * cov) >> 8), flk);
      }
    }
  }
}
