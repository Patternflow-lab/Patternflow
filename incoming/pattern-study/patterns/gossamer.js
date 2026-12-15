// ===== Patternflow pattern =====
// Title:   Gossamer
// Family:  ballooning
// Idea:    Spiders climb to the tips of a backlit meadow and pay out silk until the air lifts them away, and the silk can only be seen where it mirrors the low sun, where a thread lies square to the line from the sun, so threads streaming the same way light up only along a band through the sun that turns as the wind turns, and each glint slides along its thread as the thread sways.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 518; spider ballooning, where a spider on a tip raises its body and lets out threads that the moving air pulls until it lets go, and a thin fibre that shows a highlight only where its axis is square to the bisector of the light and the eye, which near the sun is where it lies square to the line from the sun
// Round:   518
// ===============================
// @matrix 64x128
// @knobs Lift=-1..1, Spiders=0..4, Dawn=-1..1, Veil=-1..1
//
// Knob 1: Lift. How strongly the air rises. At -1 the air barely lifts, the threads stream sideways with the wind and no spider gets away, so they wait on tiptoe with their silk out and the strands far off lie flat and glint above and below the sun; at the opening the threads lean up and downwind and a spider lets go every few seconds; at 1 the threads stand nearly straight up, spiders sail off soon after they let silk out, and the glints gather either side of the sun.
// Knob 2: Spiders. How many spiders are out: two near ones and two far strands at 0, nine and 33 at the opening, sixteen and 64 at 4. The more are up, the more silk too fine to see spreads a silver haze round the sun.
// Knob 3: Dawn. How high the sun stands. At -1 it is still behind the grass and lights it red from below; at the opening it sits on the seed heads; at 1 it has climbed well clear into a paler sky and the glints spread round it.
// Knob 4: Veil. How much silk already lies over the meadow from spiders that came down. At -1 the grass is bare; at the opening a few draped sheets catch a column of glints under the sun; at 1 the meadow is under a sheet that shines in a broad column wherever the sun is.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const MAXS = 16; // spiders at most
const NT = 3; // threads a spider
const NN = 16; // nodes a thread
const SEG = 512; // Q8, two LEDs between nodes
const NSTEM = 18;
const PREFILL = 700;
const NF = 64; // far strands, ballooners too far off to see but for their silk

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023]; // a in 65536 a turn
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];

// atan of t / 256 for t in 0..256, in 65536 a turn
const AT = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  AT[t] = 32 * t + Math.floor((t * (256 - t) * (2552 * 256 + 692 * t)) / (65536 * 256));
}
// angle of (dx, dy) in 65536 a turn, one division
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = AT[((ay << 8) / ax) | 0];
  else a = 16384 - AT[((ax << 8) / ay) | 0];
  if (dx < 0) a = 32768 - a;
  if (dy < 0) a = 65536 - a;
  return a & 65535;
}

// how brightly a fibre shines at an angle of i / 256 of a half turn to the line from the sun:
// 128 is square to it
const GL = new Int32Array(256);
// the glint's colour across its width: warm white at the middle, a faint red on one flank, blue on the other
const GR = new Int32Array(256);
const GG = new Int32Array(256);
const GB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const d = i - 128;
  const ad = d < 0 ? -d : d;
  const w = 22;
  const g = ad < w ? (((w - ad) * (w - ad) * 256) / (w * w)) | 0 : 0;
  GL[i] = g;
  const s = ((d * 256) / w) | 0;
  const sr = s < 0 ? (-s > 256 ? 256 : -s) : 0;
  const sb = s > 0 ? (s > 256 ? 256 : s) : 0;
  GR[i] = 255 - ((sb * 120) >> 8);
  GG[i] = 232 - ((sr * 70) >> 8) - ((sb * 50) >> 8);
  GB[i] = 190 - ((sr * 120) >> 8) + ((sb * 50) >> 8);
}
// the square root of the glow, 0..255: the silk too fine to see scatters light further out than the glow reaches
const SQ = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= i * 255) r++;
  SQ[i] = r;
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
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(n) {
  let x = Math.imul(n, 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return x >>> 0;
}

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 246,
    // spiders
    SX: new Int32Array(MAXS),
    SY: new Int32Array(MAXS),
    VX: new Int32Array(MAXS),
    VY: new Int32Array(MAXS),
    ST: new Int32Array(MAXS), // 0 climbing, 1 paying out, 2 aloft
    LN: new Int32Array(MAXS), // silk out, Q8 nodes
    TE: new Int32Array(MAXS), // pull it has felt
    TH: new Int32Array(MAXS), // pull it lets go at
    SM: new Int32Array(MAXS), // its stem
    CL: new Int32Array(MAXS), // how far up the stem, 0..256
    // nodes
    PX: new Int32Array(MAXS * NT * NN),
    PY: new Int32Array(MAXS * NT * NN),
    QX: new Int32Array(MAXS * NT * NN),
    QY: new Int32Array(MAXS * NT * NN),
    // stems: base x, tip x and y, Q8
    BX: new Int32Array(NSTEM),
    TX: new Int32Array(NSTEM),
    TY: new Int32Array(NSTEM),
    GM: new Uint8Array(W * H), // grass: 1 where a blade or stem stands
    VA: new Uint8Array(W * H), // how much draped silk lies here, 0..255
    FA: new Uint16Array(W * H), // which way that silk runs, 65536 a turn
    SKR: new Int32Array(H), // the sky without the sun, a row at a time
    SKG: new Int32Array(H),
    SKB: new Int32Array(H),
    RA: new Uint16Array(W * H), // the line from the sun, 65536 a turn
    FS: new Uint8Array(W * H), // how much sun reaches here through the silk, 0..255
    GW: new Uint8Array(W * H), // the sun's glow here, 0..255
    AR: new Uint16Array(W * H),
    AG: new Uint16Array(W * H),
    AB: new Uint16Array(W * H),
    sunX: 38 << 8,
    sunY: 95 << 8,
    litX: -9999,
    litY: -9999,
    si: 256, // how much sun gets through the haze, 0..256
    hz: 0, // haze now
    hzT: 0, // the haze is heading for
    hzN: 3000, // steps to the next drift of haze
    th: 0, // a thermal now, 0..256
    thN: 1500, // steps to the next thermal
    thA: 0, // its strength
    ax: 0,
    ay: 0,
    u0: 0,
    v0: 0,
    p1: 0,
    p2: 0,
    p3: 0,
    wa: 0, // the mean wind's heading
    lift: 0, // the lift this step
    TR: new Int32Array(256), // the glow's colour at each strength, for the sky
    TG: new Int32Array(256),
    TB: new Int32Array(256),
    CX: new Int32Array(W), // the draped silk's stir, a column at a time
    // far strands: middle Q8, lean, sway phase, length in LEDs, how near (256 as near as the spiders)
    RX: new Int32Array(NF),
    RY: new Int32Array(NF),
    RO: new Int32Array(NF),
    RW: new Int32Array(NF),
    RL: new Int32Array(NF),
    RP: new Int32Array(NF),
  };
}

// value noise 0..255 in cells 2^sx wide and 2^sy tall, blended between the corners
function vnoise(x, y, sx, sy, seed) {
  const X = x >> sx;
  const Y = y >> sy;
  const fx = ((x & ((1 << sx) - 1)) << 8) >> sx;
  const fy = ((y & ((1 << sy) - 1)) << 8) >> sy;
  const a = hash(X * 37 + Y * 101 + seed) & 255;
  const b = hash((X + 1) * 37 + Y * 101 + seed) & 255;
  const c = hash(X * 37 + (Y + 1) * 101 + seed) & 255;
  const d = hash((X + 1) * 37 + (Y + 1) * 101 + seed) & 255;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function buildMeadow(st) {
  const GM = st.GM;
  GM.fill(0);
  // the sward: a ragged top 10 to 18 LEDs above the foot
  let top = 114 << 8;
  for (let x = 0; x < W; x++) {
    top += ((rnd() % 1280) | 0) - 640;
    if (top < 108 << 8) top = 108 << 8;
    if (top > 118 << 8) top = 118 << 8;
    const blade = (hash(x * 7 + 3) & 7) === 0 ? 3 : 0;
    const t = (top >> 8) - blade;
    for (let y = t; y < H; y++) GM[(y << 6) | x] = 1;
  }
  // tall stems with seed heads, where spiders climb
  for (let s = 0; s < NSTEM; s++) {
    const bx = (1 + (((s * 62) / NSTEM) | 0) + (rnd() % 3)) << 8;
    const h = 14 + (rnd() % 24);
    const lean = (rnd() % 512) - 256;
    st.BX[s] = bx;
    st.TX[s] = bx + lean * 6;
    st.TY[s] = (H - 6 - h) << 8;
    if (st.TX[s] < 256) st.TX[s] = 256;
    if (st.TX[s] > (W - 2) << 8) st.TX[s] = (W - 2) << 8;
    for (let k = 0; k <= 64; k++) {
      const u = k << 2; // 0..256
      const x = (bx + (((st.TX[s] - bx) * ((u * u) >> 8)) >> 8)) >> 8;
      const y = ((H - 6) * 256 + (((st.TY[s] - (H - 6) * 256) * u) >> 8)) >> 8;
      if (x >= 0 && x < W && y >= 0 && y < H) GM[(y << 6) | x] = 1;
    }
    // a seed head: three LEDs down from the tip, one wide, a side spike every other
    const hx = st.TX[s] >> 8;
    const hy = st.TY[s] >> 8;
    for (let k = 0; k < 4; k++) {
      if (hy + k < H) GM[((hy + k) << 6) | hx] = 1;
      if ((k & 1) === 1 && hx + 1 < W && hy + k < H) GM[((hy + k) << 6) | (hx + 1)] = 1;
    }
  }
  // the edges of the grass that the sky touches
  for (let y = 1; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      if (GM[i] === 1 && (GM[i - 64] === 0 || (x > 0 && GM[i - 1] === 0) || (x < W - 1 && GM[i + 1] === 0))) GM[i] = 2;
    }
  }
  // draped silk: sheets slung between the seed heads and lying on the sward
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      let v = 0;
      if (y > 76) {
        // sheets lie sideways: cells 16 by 4 and 8 by 2, blended between their corners
        const n1 = vnoise(x, y, 4, 2, 0);
        const n2 = vnoise(x, y, 3, 1, 7919);
        let d = 0;
        // close to the sward's top or a seed head
        for (let k = 1; k <= 6; k++) {
          if (y + k < H && GM[((y + k) << 6) | x] !== 0) {
            d = 7 - k;
            break;
          }
        }
        if (GM[i] !== 0) d = 6;
        v = ((n1 + (n2 >> 1)) * d) >> 3;
        if (v > 255) v = 255;
      }
      st.VA[i] = v;
      st.FA[i] = hash(i * 13 + 5) & 65535;
    }
  }
  // the sky behind: deep blue overhead, a rose band low down
  for (let y = 0; y < H; y++) {
    const u = y << 1;
    const r = 4 + ((u * u * 40) >> 16);
    const g = 6 + ((u * 10) >> 8);
    const b = 18 + ((u * 22) >> 8);
    st.SKR[y] = r;
    st.SKG[y] = g;
    st.SKB[y] = b;
  }
}

// where the sun stands: Dawn sets its height, and it wanders a little over minutes
function sunPlace(st) {
  const k3 = st.k3s; // -4096..4096
  const t = st.now;
  const sx = (38 << 8) + ((sinA((t * 9) & 65535) * 320) >> 14) + ((sinA((t * 5 + 21000) & 65535) * 192) >> 14);
  let sy;
  if (k3 < 0) sy = (95 << 8) - ((k3 * 2560) >> 12);
  else sy = (95 << 8) - ((k3 * 10240) >> 12);
  sy += (sinA((t * 7 + 9000) & 65535) * 128) >> 14;
  st.sunX = sx;
  st.sunY = sy;
}

// the light from where the sun now stands: the line to each LED, how much reaches it, and the glow
function relight(st) {
  const sx = st.sunX;
  const sy = st.sunY;
  st.litX = sx;
  st.litY = sy;
  for (let y = 0; y < H; y++) {
    const dy = (y << 8) + 128 - sy;
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      const dx = (x << 8) + 128 - sx;
      st.RA[i] = ang(dx, dy);
      const ex = dx >> 4;
      const ey = dy >> 4;
      const r2 = ex * ex + ey * ey; // in 1/16 LED squared
      // forward scatter through silk: bright near the sun, a floor far off
      st.FS[i] = (100 + ((155 * 409600) / (409600 + r2)) | 0) & 255;
      // the glow round the disc
      const g = ((255 * 25600) / (25600 + r2)) | 0;
      st.GW[i] = r2 < 2304 ? 255 : g;
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildMeadow(st);
  for (let s = 0; s < MAXS; s++) {
    spawn(st, s);
    st.CL[s] = rnd() % 256;
    st.ST[s] = 0;
  }
  for (let f = 0; f < NF; f++) spawnFar(st, f, true);
  st.hzN = 2000 + (rnd() % 3000);
  st.thN = 600 + (rnd() % 1500);
  st.built = true;
}

function spawn(st, s) {
  const m = rnd() % NSTEM;
  st.SM[s] = m;
  st.ST[s] = 0;
  st.CL[s] = 0;
  st.LN[s] = 0;
  st.TE[s] = 0;
  st.TH[s] = 6000 + (rnd() % 24000);
  st.SX[s] = st.BX[m];
  st.SY[s] = (H - 6) << 8;
  st.VX[s] = 0;
  st.VY[s] = 0;
  const base = s * NT * NN;
  for (let j = 0; j < NT * NN; j++) {
    st.PX[base + j] = st.SX[s];
    st.PY[base + j] = st.SY[s];
    st.QX[base + j] = st.SX[s];
    st.QY[base + j] = st.SY[s];
  }
}

// a far strand comes up off the meadow, or at the start anywhere in the sky
function spawnFar(st, f, high) {
  st.RX[f] = rnd() % (W << 8);
  st.RY[f] = high ? rnd() % (112 << 8) : (104 + (rnd() % 12)) << 8;
  st.RO[f] = (rnd() % 9001) - 4500;
  st.RW[f] = rnd() & 65535;
  st.RL[f] = 4 + (rnd() % 9);
  st.RP[f] = 96 + (rnd() % 112);
}

// the moving air at (x, y), Q8 LEDs a step, into st.ax and st.ay
function air(st, x, y) {
  let u = st.u0;
  let v = st.v0;
  // three travelling eddies, each a stream function so the air neither piles up nor thins
  const p1 = ((x * 683) >> 8) + ((y * 394) >> 8) - st.p1;
  const c1 = cosA(p1 & 65535);
  u += (c1 * 4) >> 14;
  v -= (c1 * 7) >> 14;
  const p2 = ((y * 1024) >> 8) - ((x * 410) >> 8) + st.p2;
  const c2 = cosA(p2 & 65535);
  u += (c2 * 7) >> 14;
  v += (c2 * 3) >> 14;
  const p3 = ((x * 2731) >> 8) + ((y * 1092) >> 8) + st.p3;
  const c3 = cosA(p3 & 65535);
  u += (c3 * 2) >> 14;
  v -= (c3 * 4) >> 14;
  st.ax = u;
  st.ay = v;
}

function step(st) {
  st.now++;
  const k1 = st.k1s; // -4096..4096
  const n = 2 + ((st.k2s * 14) >> 12);
  // haze drifts over the sun now and then
  if (--st.hzN <= 0) {
    st.hzT = st.hzT > 0 ? 0 : 30 + (rnd() % 40);
    st.hzN = st.hzT > 0 ? 400 + (rnd() % 600) : 3000 + (rnd() % 4500);
  }
  st.hz += ((st.hzT - st.hz) * 3) >> 8;
  if (st.hzT > st.hz && st.hz < st.hzT) st.hz++;
  st.si = 256 - st.hz;
  // now and then a thermal comes up off the meadow and lifts many at once
  if (--st.thN <= 0) {
    st.thA = 120 + (rnd() % 136);
    st.thN = 1500 + (rnd() % 3000);
  }
  st.th += ((st.thA - st.th) * 6) >> 8;
  if (st.thA > 0) st.thA -= 1;
  // lift a step, Q8 LEDs: about one LED a second at -1, five at the opening, eleven at 1
  const base = 2 + ((((k1 + 4096) * 50) / 8192) | 0);
  const lift = (((base * (256 + st.th)) >> 8) * 3) >> 2;
  sunPlace(st);
  // the mean wind veers through the morning, the lift on top of it, and the eddies' phases this step
  const t = st.now;
  const wa = (sinA((t * 13) & 65535) * 5000 + sinA((t * 8 + 30000) & 65535) * 3500) >> 14;
  st.wa = wa;
  st.lift = lift;
  st.u0 = (cosA(wa) * 14) >> 14;
  st.v0 = ((sinA(wa) * 14) >> 14) - lift;
  st.p1 = (t * 173) & 65535;
  st.p2 = (t * 241) & 65535;
  st.p3 = (t * 389) & 65535;
  const SX = st.SX;
  const SY = st.SY;
  const PX = st.PX;
  const PY = st.PY;
  const QX = st.QX;
  const QY = st.QY;
  for (let s = 0; s < n; s++) {
    const m = st.SM[s];
    const bi = s * NT * NN;
    if (st.ST[s] === 0) {
      // climbing the stem
      st.CL[s] += 3;
      const u = st.CL[s] > 256 ? 256 : st.CL[s];
      SX[s] = st.BX[m] + (((st.TX[m] - st.BX[m]) * ((u * u) >> 8)) >> 8);
      SY[s] = (H - 6) * 256 + (((st.TY[m] - (H - 6) * 256) * u) >> 8);
      if (st.CL[s] >= 256) st.ST[s] = 1;
      for (let j = 0; j < NT * NN; j++) {
        PX[bi + j] = SX[s];
        PY[bi + j] = SY[s];
        QX[bi + j] = SX[s];
        QY[bi + j] = SY[s];
      }
      continue;
    }
    if (st.ST[s] === 1) {
      // on tiptoe, letting silk out; the pull on it grows with the silk and the lift
      if (st.LN[s] < (NN - 1) << 8) st.LN[s] += 18;
      st.TE[s] += (lift * (st.LN[s] >> 8)) >> 4;
      if (st.TE[s] > st.TH[s] && st.LN[s] > 6 << 8) {
        st.ST[s] = 2;
        st.VX[s] = 0;
        st.VY[s] = -8;
      }
    } else {
      // aloft: carried by the air, sinking through it a little under its own weight
      air(st, SX[s], SY[s]);
      st.VX[s] += ((st.ax - st.VX[s]) * 20) >> 8;
      st.VY[s] += ((st.ay + 8 - st.VY[s]) * 20) >> 8;
      SX[s] += st.VX[s];
      SY[s] += st.VY[s];
      if (SY[s] < -16 << 8 || SX[s] < -24 << 8 || SX[s] > (W + 24) << 8 || SY[s] > (H + 8) << 8) {
        spawn(st, s);
        continue;
      }
    }
    const li = st.LN[s] >> 8;
    for (let k = 0; k < NT; k++) {
      const b = bi + k * NN;
      PX[b] = SX[s];
      PY[b] = SY[s];
      QX[b] = SX[s];
      QY[b] = SY[s];
      const ox = (k * 2731 + s * 1499) & 8191;
      // the threads of one spider fan out sideways from its spinnerets
      const sp = (k - 1) * 4;
      for (let i = 1; i < NN; i++) {
        const j = b + i;
        if (i > li) {
          PX[j] = PX[j - 1];
          PY[j] = PY[j - 1];
          QX[j] = PX[j];
          QY[j] = PY[j];
          continue;
        }
        const x = PX[j];
        const y = PY[j];
        // the eddies are 24 LEDs and longer, so two neighbouring nodes share one reading
        if (i & 1) air(st, x + ox, y);
        let vx = x - QX[j];
        let vy = y - QY[j];
        vx += ((st.ax + sp - vx) * 70) >> 8;
        vy += ((st.ay - vy) * 70) >> 8;
        QX[j] = x;
        QY[j] = y;
        PX[j] = x + vx;
        PY[j] = y + vy;
      }
      // each node keeps two LEDs from the one before, pulled from the root outwards
      for (let it = 0; it < 1; it++) {
        for (let i = 1; i <= li && i < NN; i++) {
          const j = b + i;
          let dx = PX[j] - PX[j - 1];
          let dy = PY[j] - PY[j - 1];
          if (dx > 4096) dx = 4096;
          if (dx < -4096) dx = -4096;
          if (dy > 4096) dy = 4096;
          if (dy < -4096) dy = -4096;
          if (dx === 0 && dy === 0) {
            dx = st.ax * 4 + 1;
            dy = st.ay * 4;
          }
          const d2 = dx * dx + dy * dy;
          let f = (d2 - SEG * SEG) >> 11;
          if (f > 128) f = 128;
          if (f < -128) f = -128;
          PX[j] = PX[j - 1] + dx - ((dx * f) >> 8);
          PY[j] = PY[j - 1] + dy - ((dy * f) >> 8);
        }
      }
    }
  }
  // the far strands ride the same air, slower for being further off
  const nf = 2 + ((st.k2s * 62) >> 12);
  const RX = st.RX;
  const RY = st.RY;
  for (let f = 0; f < nf; f++) {
    air(st, RX[f], RY[f]);
    RX[f] += (st.ax * st.RP[f]) >> 8;
    RY[f] += (st.ay * st.RP[f]) >> 8;
    if (RY[f] < -8 << 8 || RX[f] < -8 << 8 || RX[f] > (W + 8) << 8 || RY[f] > (H + 4) << 8) spawnFar(st, f, false);
  }
  // spiders beyond the count wait at the foot of a stem
  for (let s = n; s < MAXS; s++) {
    if (st.ST[s] !== 0 || st.CL[s] !== 0) spawn(st, s);
  }
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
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
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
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

// add a soft dot of colour (r, g, b) at (x, y) Q8, spread over the four LEDs round it
function splat(st, x, y, r, g, b) {
  const ix = x >> 8;
  const iy = y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const fx = x & 255;
  const fy = y & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  const i = (iy << 6) | ix;
  const AR = st.AR;
  const AG = st.AG;
  const AB = st.AB;
  AR[i] += (r * w00) >> 8;
  AG[i] += (g * w00) >> 8;
  AB[i] += (b * w00) >> 8;
  AR[i + 1] += (r * w10) >> 8;
  AG[i + 1] += (g * w10) >> 8;
  AB[i + 1] += (b * w10) >> 8;
  AR[i + 64] += (r * w01) >> 8;
  AG[i + 64] += (g * w01) >> 8;
  AB[i + 64] += (b * w01) >> 8;
  AR[i + 65] += (r * w11) >> 8;
  AG[i + 65] += (g * w11) >> 8;
  AB[i + 65] += (b * w11) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const dxs = st.sunX - st.litX;
  const dys = st.sunY - st.litY;
  if (dxs > 64 || dxs < -64 || dys > 64 || dys < -64) relight(st);
  const AR = st.AR;
  const AG = st.AG;
  const AB = st.AB;
  const si = st.si;
  const n = 2 + ((st.k2s * 14) >> 12);
  const RA = st.RA;
  const FS = st.FS;
  // the threads: each two-LED piece shines by how square it lies to the line from the sun
  for (let s = 0; s < n; s++) {
    if (st.ST[s] === 0) continue;
    const li = st.LN[s] >> 8;
    const bi = s * NT * NN;
    for (let k = 0; k < NT; k++) {
      const b = bi + k * NN;
      for (let i = 1; i <= li && i < NN; i++) {
        const j = b + i;
        const x0 = st.PX[j - 1];
        const y0 = st.PY[j - 1];
        const dx = st.PX[j] - x0;
        const dy = st.PY[j] - y0;
        const mx = (x0 + (dx >> 1)) >> 8;
        const my = (y0 + (dy >> 1)) >> 8;
        if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
        const m = (my << 6) | mx;
        const a = (ang(dx, dy) - RA[m]) & 32767;
        const gi = a >> 7;
        const fs = (FS[m] * si) >> 8;
        // the young end of the silk is finer and fainter
        const fine = i === li ? 128 : 256;
        const gl = (GL[gi] * fs * fine) >> 16;
        const bs = (fs * 112 * fine) >> 16;
        const r = (bs * 236 + gl * GR[gi]) >> 8;
        const g = (bs * 214 + gl * GG[gi]) >> 8;
        const bl = (bs * 200 + gl * GB[gi]) >> 8;
        if (r + g + bl < 12) continue;
        // two dots a piece, an LED apart
        splat(st, x0 + (dx >> 2), y0 + (dy >> 2), r, g, bl);
        splat(st, x0 + ((dx * 3) >> 2), y0 + ((dy * 3) >> 2), r, g, bl);
      }
    }
    // the spider itself, a bead lit from behind
    const fs = FS[((st.SY[s] >> 8) < 0 ? 0 : (st.SY[s] >> 8) > H - 1 ? H - 1 : st.SY[s] >> 8) * 64 + ((st.SX[s] >> 8) < 0 ? 0 : (st.SX[s] >> 8) > W - 1 ? W - 1 : st.SX[s] >> 8)];
    const v = (fs * si) >> 8;
    splat(st, st.SX[s], st.SY[s], (v * 200) >> 8, (v * 120) >> 8, (v * 60) >> 8);
  }
  // the far strands: short and faint, hanging below the wind, flashing as their sway turns them square to the sun
  const nf = 2 + ((st.k2s * 62) >> 12);
  const tn = st.now;
  // they lie along the air going past them: up and downwind, flatter when the lift is weak
  const wth = ang((cosA(st.wa & 65535) * 14) >> 6, ((sinA(st.wa & 65535) * 14) >> 6) - (st.lift << 8));
  for (let f = 0; f < nf; f++) {
    const mx = st.RX[f] >> 8;
    const my = st.RY[f] >> 8;
    if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
    const th = wth + st.RO[f] + ((sinA((st.RW[f] + tn * (90 + ((f * 37) & 127))) & 65535) * 8000) >> 14);
    const m = (my << 6) | mx;
    // seen from further off, a strand shines over twice the angle a near one does
    const gi = 128 + ((((th - RA[m]) & 32767) - 16384) >> 8);
    const fs = (FS[m] * si) >> 8;
    const gl = (GL[gi] * (fs + 160)) >> 9;
    const bs = (fs * 96) >> 8;
    const r = (bs * 236 + gl * GR[gi]) >> 8;
    const g = (bs * 214 + gl * GG[gi]) >> 8;
    const bl = (bs * 200 + gl * GB[gi]) >> 8;
    if (r + g + bl < 12) continue;
    const L = st.RL[f];
    const dx = cosA(th & 65535) >> 6;
    const dy = sinA(th & 65535) >> 6;
    const x0 = st.RX[f] - ((dx * L) >> 1);
    const y0 = st.RY[f] - ((dy * L) >> 1);
    for (let q = 0; q <= L; q++) splat(st, x0 + dx * q, y0 + dy * q, r, g, bl);
  }
  // draped silk on the meadow, its fibres stirring a little in the air
  const vk = (st.k4s + 4096) >> 5; // 0..256
  const sway = (sinA((st.now * 211) & 65535) * 1800) >> 14;
  for (let x = 0; x < W; x++) st.CX[x] = sway + ((sinA(((x << 10) + st.now * 97) & 65535) * 900) >> 14);
  for (let y = 77; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      const va = (st.VA[i] * vk) >> 8;
      if (va === 0) continue;
      const a = (st.FA[i] + st.CX[x] - RA[i]) & 32767;
      const gi = a >> 7;
      const fs = (FS[i] * si) >> 8;
      const gl = (GL[gi] * fs * va) >> 16;
      const bs = (fs * va * 110) >> 16;
      AR[i] += (bs * 236 + gl * GR[gi]) >> 7;
      AG[i] += (bs * 214 + gl * GG[gi]) >> 7;
      AB[i] += (bs * 200 + gl * GB[gi]) >> 7;
    }
  }
  // the sky, the sun's glow behind the grass, the grass dark against it with its edges lit
  const k3 = st.k3s;
  // the sun's colour: deep red low, pale gold high
  const up = (k3 + 4096) >> 5; // 0..256
  const cr = 255;
  const cg = 120 + ((up * 110) >> 8);
  const cb = 60 + ((up * 120) >> 8);
  const sun = (si * 255) >> 8;
  const TR = st.TR;
  const TG = st.TG;
  const TB = st.TB;
  // the more spiders are up, the more silk too fine to see hangs in the air and spreads a silver haze round the sun
  const mist = (st.k2s * 24 * si) >> 20;
  for (let k = 0; k < 256; k++) {
    const gw = (k * sun) >> 8;
    const sv = (SQ[k] * mist) >> 8;
    TR[k] = ((gw * cr) >> 8) + ((sv * 200) >> 8);
    TG[k] = ((gw * cg) >> 8) + ((sv * 205) >> 8);
    TB[k] = ((gw * cb) >> 8) + ((sv * 225) >> 8);
  }
  const GM = st.GM;
  const GW = st.GW;
  for (let y = 0; y < H; y++) {
    const sr = st.SKR[y];
    const sg = st.SKG[y];
    const sb = st.SKB[y];
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      const kind = GM[i];
      let r;
      let g;
      let b;
      if (kind === 0) {
        const k = GW[i];
        r = sr + TR[k];
        g = sg + TG[k];
        b = sb + TB[k];
      } else if (kind === 2) {
        // the grass's edge, lit by the glow behind it at half strength
        const k = GW[i];
        r = 3 + (TR[k] >> 1);
        g = 4 + (TG[k] >> 1);
        b = 3 + (TB[k] >> 1);
      } else {
        r = 3;
        g = 4;
        b = 3;
      }
      r += AR[i];
      g += AG[i];
      b += AB[i];
      AR[i] = 0;
      AG[i] = 0;
      AB[i] = 0;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
