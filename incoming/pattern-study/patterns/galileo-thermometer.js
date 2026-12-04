// ===== Patternflow pattern =====
// Title:   Galileo Thermometer
// Family:  galileothermo
// Idea:    A tall glass cylinder of clear liquid stands in front of a navy backdrop with warm lamp bokeh, and jewel-coloured glass bulbs with silver tags float in it, sinking one after another as the room warms and rising one after another as it cools, while the neutral ones hang between top and bottom, bob, nudge past each other and settle.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Galileo thermometer, bulbs of coloured liquid with tagged weights in a sealed column (Florence, Accademia del Cimento era, 17th century, year from memory); the density model with a stratified column, the contacts and the drawing original, pattern round 348
// Round:   348
// ===============================
// @matrix 64x128
// @knobs Bulbs=4..11, Swing=0.5..4, Spread=0.3..1.2, Syrup=0..1
//
// Knob 1: Bulbs. How many bulbs hang in the column, 4 at the opening up to 11. Four are 14 LED across and ten or eleven are 10 across, the sizes sliding as the knob turns. A bulb added or taken away fades in or out in about a fifth of a second while the others glide to their new densities. The mean travel of a bulb between the walls falls from 50 LED at 4 bulbs to 39 at 11.
// Knob 2: Swing. How far the room temperature wanders, 0.5 to 4, opening at 2. At 0.5 a free bulb drifts about 3 LED a second and the four of them between them reach or leave a wall about 5 times a minute; at 2 a free bulb moves 6 LED a second and they do it 22 times a minute; at 4 it moves 8 LED a second, 25 times a minute, and the whole set sinks and rises end to end, bulb by bulb.
// Knob 3: Spread. How far apart neighbouring bulbs' densities are, 0.3 to 1.2 of the column's gradient, opening at 0.3. At 0.3 four bulbs span less than one gradient, so all of them are free at once and jostle past each other as a crowd; at 1.2 eight bulbs span 8.4 gradients, only one or two are free at a time (a free bulb's speed drops from 3.2 to 1.1 LED a second) and the rest wait in two piles, floaters under the cap and sinkers on their tags at the base.
// Knob 4: Syrup. How thick the liquid is, 0 to 1, opening at 0.06. Thin liquid lets a bulb overshoot its level, bob against the wall and keep a small convective jostle going; thick liquid is overdamped, so a bulb creeps and trails the temperature, the bounce is gone and the jostle is a tenth of its size. With six bulbs a free one moves 2.8 LED a second at 0 and 1.1 at 1.
//
// The glass. A cylinder 28 LED wide (x 18 to 45) stands from y 10 to y 114 in front of a navy backdrop (rows from 4,8,26 at the top through 7,12,38 at the middle to 3,6,20 at the foot), with a brass cap above and a brass foot below. A lamp sits off the left edge: a disc 46 LED across centred at x -7, y 57, with a halo, and twelve out-of-focus discs 8 to 18 LED across in amber, orange and rose, one blue-grey. The column bends the backdrop as a lens does, mirroring it, so the lamp's glow shows faintly on the right inside the liquid. A strip of reflection runs down the left of the glass from y 13 to y 92, with a short second one at y 97 to 108. The liquid tints from blue-teal when the room is cold to amber when it is warm.
//
// The bulbs. Each is a sphere lit from the top left: a bright specular blob there, a darker lower rim, a glow on the lower right where the glass focuses light, and a small warm patch for the inverted lamp. Ruby, amber, lime, teal, violet and rose, in an order that puts different colours next to each other in density. A silver tag hangs under each bulb on a 1 LED line, a disc 4 LED across with a bright dot. No bulb carries a letter or a number.
//
// The physics. Every bulb has a density, spread evenly about the middle. The liquid has the same density all the way up except for a gradient, denser at the bottom, so a bulb whose density is inside the gradient hangs where the liquid matches it, and one outside it sits under the cap (lighter) or on its tag at the base (heavier). The temperature is a sum of four sines with periods of 23.5, 14.5, 8.8 and 5.6 s, slowed in proportion to the column's reach once a set is wider than about five bulbs at 0.3 (six times slower at 11 bulbs and 1.2), plus a swell of 153 s sized so the outermost bulb of any set is carried off its wall now and then. Two slower clocks, 78 and 110 s, make the gradient itself breathe by up to a quarter, so one temperature never puts the bulbs at the same heights twice. The liquid thins as it warms and every matching level moves down. Drag is linear plus quadratic, Syrup sets the linear part, and bulbs push each other out of the way in the 24 LED of free width, tags included, sliding sideways when they have to. Over 900 s at 144 knob settings no bulb stayed on a wall longer than 150 s.
//
// The device twin, galileo-thermometer.h, draws the same frames: the model is integers (positions in 4096ths of a LED, 8192 us ticks, a xorshift32 for the jostle seeded by one 32-bit draw) and every table, the sine included, is built from integers. Run against it for 240 s at five knob settings the two sides differ by nothing.

const W = 64;
const H = 128;
const U = 4096; // one LED in the model
const TICK_US = 8192;
const NB = 11;
const XL = 20 * U; // free width of the liquid, x 20 to 43
const XR = 44 * U;
const YT = 11 * U; // free height, y 11 to 112
const YB = 113 * U;
const TAGL = 6 * U; // a tag hangs this far under the bulb
const TAGC = 4 * U; // its disc centre
const TAGR = 2 * U;
const DIA2 = [0, 0, 0, 0, 28, 26, 25, 23, 22, 21, 20, 20]; // bulb width by count, in half LED
const KB = 922; // spring of the column, Q16 per density unit
const KQ = 18;
const SWEEP = 4400; // the largest set whose temperature clocks run at full pace
const PUSH = 96; // the most a contact moves a bulb in one pass, in 256ths of a LED

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// sine in Q14, 1024 steps a turn: an odd polynomial on the first quarter turn, mirrored.
// Integers only, so the device builds the same table whatever its libm rounds to.
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i & 511;
  const z = (q <= 256 ? q : 512 - q) * 64;
  const z2 = (z * z) >> 14;
  const z3 = (z2 * z) >> 14;
  const z5 = (z3 * z2) >> 14;
  const z7 = (z5 * z2) >> 14;
  let s = ((25738 * z) >> 14) - ((10583 * z3) >> 14) + ((1306 * z5) >> 14) - ((77 * z7) >> 14);
  s = s > 16384 ? 16384 : s;
  SIN[i] = i < 512 ? s : -s;
}

// the clocks of the temperature, as increments of a 32-bit phase a tick
const RATE = [183, 296, 486, 760, 28, 55, 39];
const INC = RATE.map((r) => r * TICK_US);
const PH0 = [2131917540, 2324511283, 2078752388, 333434774, 0, 1000000000, 3000000000];
const WGT = [97, 73, 53, 33];

// the sphere: 33 by 33 samples of the unit disc, brightness, specular and the warm patch
const SPH_B = new Uint8Array(33 * 33);
const SPH_H = new Uint8Array(33 * 33);
const SPH_R = new Uint8Array(33 * 33);
{
  const LX = -115, LY = -141, LZ = 179;
  for (let v = 0; v < 33; v++)
    for (let u = 0; u < 33; u++) {
      const nx = (u - 16) * 16, ny = (v - 16) * 16;
      const rr = nx * nx + ny * ny;
      const nz = rr < 65536 ? isqrt(65536 - rr) : 0;
      let lam = (nx * LX + ny * LY + nz * LZ) >> 8;
      lam = lam < 0 ? 0 : lam;
      const rim = ((256 - nz) * (256 - nz)) >> 8;
      let b = 124 + ((lam * 110) >> 8) - ((rim * 92) >> 8);
      const cx = nx - 108, cy = ny - 102;
      let cw = 16384 - (cx * cx + cy * cy);
      cw = cw < 0 ? 0 : cw >> 6;
      b += (((cw * cw) >> 8) * 84) >> 8;
      SPH_B[v * 33 + u] = clampi(b, 0, 255);
      const hx = nx + 92, hy = ny + 108;
      let t = 7000 - (hx * hx + hy * hy);
      t = t < 0 ? 0 : t;
      const h = (t * 9) >> 8;
      SPH_H[v * 33 + u] = (h * h) >> 8;
      const rx = ((nx - 72) * 3) >> 1, ry = (ny - 87) * 2;
      let m = 5200 - (rx * rx + ry * ry);
      m = m < 0 ? 0 : m;
      SPH_R[v * 33 + u] = clampi(m >> 5, 0, 150);
    }
}

// jewel colours
const JEWEL = [
  [208, 22, 58], // ruby
  [255, 156, 18], // amber
  [150, 232, 34], // lime
  [0, 196, 176], // teal
  [138, 58, 240], // violet
  [255, 96, 168], // rose
];

// ---- the scene: backdrop, glass, brass, built once -------------------------------

const SCENE = new Uint8Array(W * H * 3);
const GLOSS = new Uint8Array(4 * H); // reflection strips: x 21, 22, 42, 43, alpha by row
const GX = [21, 22, 42, 43];
{
  const bd = new Uint8Array(W * H * 3);
  const lerp3 = (a, b, t, T) => [0, 1, 2].map((c) => a[c] + (((b[c] - a[c]) * t / T) | 0));
  const BOKEH = [
    [-7, 57, 23, 255, 176, 88, 108],
    [8, 14, 7, 255, 160, 60, 68],
    [13, 31, 4, 255, 120, 70, 56],
    [4, 98, 8, 255, 170, 80, 64],
    [14, 112, 6, 255, 110, 90, 48],
    [6, 121, 4, 255, 200, 120, 44],
    [54, 16, 6, 255, 150, 70, 44],
    [58, 40, 9, 255, 175, 95, 40],
    [52, 70, 5, 255, 110, 110, 36],
    [59, 92, 8, 255, 160, 80, 38],
    [50, 112, 5, 255, 140, 90, 33],
    [60, 8, 4, 220, 150, 110, 32],
    [56, 58, 6, 80, 170, 190, 24],
  ];
  for (let y = 0; y < H; y++) {
    const row = y < 64 ? lerp3([4, 8, 26], [7, 12, 38], y, 64) : lerp3([7, 12, 38], [3, 6, 20], y - 64, 63);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let r = row[0], g = row[1], b = row[2];
      // halo of the lamp
      {
        const dx = x - -3, dy = y - 58;
        let f = 256 - (((dx * dx + dy * dy) * 256) / 4096 | 0);
        f = f < 0 ? 0 : (f * f) >> 8;
        r += (76 * f) >> 8;
        g += (42 * f) >> 8;
        b += (16 * f) >> 8;
      }
      for (const [cx, cy, rad, cr, cg, cb, al] of BOKEH) {
        if (x < cx - rad - 3 || x > cx + rad + 3 || y < cy - rad - 3 || y > cy + rad + 3) continue;
        const dxq = x * 256 + 128 - cx * 256, dyq = y * 256 + 128 - cy * 256;
        const d2 = dxq * dxq + dyq * dyq;
        const r8 = rad * 256;
        const sd = ((r8 * r8 - d2) / (2 * r8)) | 0;
        let cov = ((sd + 512) * 64) >> 8;
        cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
        if (!cov) continue;
        let q = ((d2 >> 8) * 256 / ((r8 * r8) >> 8)) | 0;
        q = q > 256 ? 256 : q;
        const fi = 200 + ((q * 56) >> 8);
        const k = (((cov * fi) >> 8) * al) >> 8;
        r += (cr * k) >> 8;
        g += (cg * k) >> 8;
        b += (cb * k) >> 8;
      }
      bd[p] = r > 255 ? 255 : r;
      bd[p + 1] = g > 255 ? 255 : g;
      bd[p + 2] = b > 255 ? 255 : b;
    }
  }
  SCENE.set(bd);
  const put = (x, y, r, g, b) => {
    const p = (y * W + x) * 3;
    SCENE[p] = r > 255 ? 255 : r < 0 ? 0 : r;
    SCENE[p + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
    SCENE[p + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
  };
  // brass across a width: lit from the left
  const MET = new Int32Array(64);
  for (let i = 0; i < 28; i++) {
    const t = i - 7;
    const b1 = Math.max(0, 100 - t * t);
    const t2 = i - 25;
    const b2 = Math.max(0, 9 - t2 * t2);
    MET[i] = Math.min(255, 58 + b1 * 2 + b2 * 5 + (i === 0 ? -30 : 0));
  }
  const brass = (x, y, x0, k) => {
    const m = (MET[x - x0] * k) >> 8;
    put(x, y, (214 * m) >> 8, (160 * m) >> 8, (74 * m) >> 8);
  };
  // glass walls and the liquid
  for (let y = 10; y <= 114; y++) {
    for (let x = 18; x <= 45; x++) {
      const p = (y * W + x) * 3;
      const br = bd[p], bg = bd[p + 1], bb = bd[p + 2];
      if (x === 18 || x === 45) put(x, y, ((br * 115) >> 8) + 4, ((bg * 115) >> 8) + 8, ((bb * 115) >> 8) + 16);
      else if (x === 19) put(x, y, ((br * 150) >> 8) + 30, ((bg * 150) >> 8) + 52, ((bb * 150) >> 8) + 80);
      else if (x === 44) put(x, y, ((br * 150) >> 8) + 24, ((bg * 150) >> 8) + 42, ((bb * 150) >> 8) + 66);
      else {
        let xs = 32 + (((63 - 2 * x) * 205) >> 8);
        xs = xs < 0 ? 0 : xs > 63 ? 63 : xs;
        const q = (y * W + xs) * 3;
        // the lens darkens the edges of the column and the depth darkens the bottom
        const e = x - 20;
        const ed = e < 2 ? 190 + e * 28 : e > 21 ? 190 + (23 - e) * 28 : 256;
        const dep = 256 - (((y - 11) * 64) / 102 | 0);
        const k = ((ed * dep) >> 8) * 120 >> 8;
        put(x, y, (bd[q] * k) >> 8, (bd[q + 1] * k) >> 8, (bd[q + 2] * k) >> 8);
        // cleaner, lighter base so the tint has something to work on
        const o = (y * W + x) * 3;
        SCENE[o] = Math.min(255, SCENE[o] + 3);
        SCENE[o + 1] = Math.min(255, SCENE[o + 1] + 10);
        SCENE[o + 2] = Math.min(255, SCENE[o + 2] + 16);
      }
    }
  }
  // the thick glass at the bottom
  for (let y = 113; y <= 114; y++)
    for (let x = 19; x <= 44; x++) {
      const m = y === 113 ? 1 : 0;
      put(x, y, m ? 96 : 40, m ? 126 : 60, m ? 150 : 84);
    }
  // cap
  const capRows = [
    [1, 25, 38, 120],
    [2, 22, 41, 200],
    [3, 20, 43, 256],
    [4, 20, 43, 256],
    [5, 20, 43, 232],
    [6, 20, 43, 190],
    [7, 19, 44, 256],
    [8, 18, 45, 256],
    [9, 18, 45, 120],
  ];
  for (const [y, x0, x1, k] of capRows) for (let x = x0; x <= x1; x++) brass(x, y, 18, k);
  // foot
  for (let y = 115; y <= 116; y++) for (let x = 18; x <= 45; x++) brass(x, y, 18, y === 115 ? 256 : 150);
  const foot = [
    [117, 15, 48, 256],
    [118, 15, 48, 236],
    [119, 15, 48, 200],
    [120, 13, 50, 190],
    [121, 13, 50, 170],
    [122, 13, 50, 150],
    [123, 13, 50, 120],
    [124, 14, 49, 230],
  ];
  for (const [y, x0, x1, k] of foot)
    for (let x = x0; x <= x1; x++) {
      const m = MET[Math.min(27, Math.max(0, Math.round(((x - x0) * 27) / (x1 - x0))))];
      const mm = (m * k) >> 8;
      put(x, y, (214 * mm) >> 8, (160 * mm) >> 8, (74 * mm) >> 8);
    }
  // the floor in front, darker, with a shadow under the foot
  for (let y = 125; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const sh = x >= 8 && x <= 55 ? 150 : 210;
      SCENE[p] = (bd[p] * sh) >> 8;
      SCENE[p + 1] = (bd[p + 1] * sh) >> 8;
      SCENE[p + 2] = (bd[p + 2] * sh) >> 8;
    }
  // reflection strips, alpha by row
  for (let y = 0; y < H; y++) {
    let a = 0;
    if (y >= 13 && y < 24) a = (((y - 13) * 256) / 11) | 0;
    else if (y >= 24 && y < 78) a = 256;
    else if (y >= 78 && y < 92) a = (((92 - y) * 256) / 14) | 0;
    let b = 0;
    if (y >= 97 && y <= 108) b = y < 99 ? (y - 96) * 110 : y > 106 ? (109 - y) * 110 : 256;
    const s = a > b ? a : b;
    GLOSS[0 * H + y] = (s * 150) >> 8;
    GLOSS[1 * H + y] = (s * 84) >> 8;
    GLOSS[2 * H + y] = y >= 16 && y <= 106 ? 22 : 0;
    GLOSS[3 * H + y] = y >= 16 && y <= 106 ? 50 : 0;
  }
}

// ---- the state -----------------------------------------------------------------------

function newState() {
  return {
    ready: false,
    cap: PUSH,
    n: 0,
    acc: 0,
    settle: 0,
    first: true,
    rs: 0x2545f491 | 0,
    ph: Uint32Array.from(PH0),
    gr: 256,
    f256: 128, sp: 1228, sy: 61, // Swing as a share of its top, Spread in 4096ths of the column's gradient, Syrup in 1024ths
    temp: 128,
    px: new Int32Array(NB), py: new Int32Array(NB), vx: new Int32Array(NB), vy: new Int32Array(NB),
    rad: new Int32Array(NB), radT: new Int32Array(NB), dens: new Int32Array(NB), densT: new Int32Array(NB),
    alpha: new Int32Array(NB), act: new Uint8Array(NB),
    fb: new Uint8Array(W * H * 3),
  };
}

function rnd(st) {
  let x = st.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  st.rs = x | 0;
  return x >>> 0;
}

// density of slot k when n bulbs hang, in 4096ths of the column's gradient, about the middle
const densOf = (st, k, n) => ((2 * k - n + 1) * st.sp) >> 1;

// the temperature: the liquid's density about the middle, and the tint
function climate(st) {
  const p = st.ph;
  // the room warms and cools at the same pace in LED a second whatever the size of the set
  const half0 = ((st.n - 1) * st.sp) >> 1;
  st.scale = half0 + 2048 <= SWEEP ? 256 : ((256 * SWEEP) / (half0 + 2048)) | 0;
  let w = 0;
  for (let i = 0; i < 4; i++) w += WGT[i] * SIN[p[i] >>> 22];
  w >>= 8;
  const wd = SIN[p[4] >>> 22];
  const half = ((st.n - 1) * st.sp) >> 1;
  const reach = half + 2048;
  const amp = (reach * st.f256) >> 8;
  const need = reach - 2600 - (((reach * st.f256) >> 8) >> 1);
  // a wide set needs the swell to carry the end bulbs off their walls now and then
  const extra = reach > 6000 ? reach - 6000 : 0;
  const ampD = (need > 0 ? need : 0) + (reach >> 4) + extra;
  st.rho = ((amp >> 4) * w >> 10) + ((ampD >> 4) * wd >> 10);
  st.gr = 256 + ((SIN[p[5] >>> 22] * 5) >> 11) + ((SIN[p[6] >>> 22] * 4) >> 11);
  const wmix = w + (wd >> 1);
  st.temp = clampi(128 - ((wmix * (24 + (st.f256 >> 1))) >> 14), 0, 256);
}

// the rest height of a density in 4096ths of the free run, 2048 mid, before the walls clip it
const ynOf = (st, d) => 2048 + ((((d - st.rho) * 256) / st.gr) | 0);

// where bulb k hangs at rest for a density of the liquid, centre y
function restY(st, k) {
  const r = st.rad[k];
  const ymin = YT + r, ymax = YB - r - TAGL;
  const yn = clampi(ynOf(st, st.dens[k]), 0, 4096);
  return ymin + (((ymax - ymin) >> 4) * yn >> 8);
}

function place(st, k) {
  const n = st.n;
  st.rad[k] = st.radT[k];
  st.dens[k] = st.densT[k];
  st.vx[k] = 0;
  st.vy[k] = 0;
  const r = st.rad[k];
  const j = (rnd(st) >>> 20) % 1024;
  const jit = (j - 512) * 2; // up to a quarter LED either way
  const xmin = XL + r, xmax = XR - r;
  const pitch = 2 * r + TAGL + U;
  const yn = ynOf(st, st.dens[k]);
  if (yn < 0 || yn > 4096) {
    // in a pile: floaters from the cap down, sinkers from the base up, two across
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const dd = ynOf(st, densOf(st, i, n));
      if (yn < 0 ? i < k && dd < 0 : i > k && dd > 4096) idx++;
    }
    const left = yn < 0 ? !(idx & 1) : idx & 1;
    st.px[k] = (left ? xmin : xmax) + (left ? jit : -jit);
    st.py[k] = yn < 0 ? YT + r + (idx >> 1) * pitch : YB - r - TAGL - (idx >> 1) * pitch;
  } else {
    st.px[k] = ((XL + XR) >> 1) + (k & 1 ? 1 : -1) * (((xmax - xmin) * 3) >> 3) + jit;
    st.py[k] = restY(st, k);
  }
}

function setN(st, n) {
  const first = st.first;
  st.first = false;
  const d = DIA2[n] * (U >> 2);
  for (let k = 0; k < NB; k++) {
    const on = k < n;
    st.radT[k] = d;
    st.densT[k] = densOf(st, k, n);
    if (on && !st.act[k] && st.alpha[k] === 0) {
      st.n = n;
      climate(st);
      place(st, k);
      st.alpha[k] = first ? 256 : 0;
    }
    st.act[k] = on ? 1 : 0;
  }
  st.n = n;
  st.settle = 4;
}

// ---- the contacts --------------------------------------------------------------------

// two circles, A on body i (offset below its centre by oa) and B on body j; push both out.
// Bulbs that overlap nearly level are judged as if the lighter one (i) stood a little higher,
// so a bulb squeezed between two others and the glass always has a way out, down.
function contact(st, i, j, oa, ra, ob, rb, bias) {
  const ax = st.px[i], ay = st.py[i] + oa, bx = st.px[j], by = st.py[j] + ob;
  const dx = (bx - ax) >> 4;
  let dy = (by - ay) >> 4;
  const D = (ra + rb) >> 4;
  if (dx >= D || dx <= -D || dy >= D || dy <= -D) return;
  if (bias) {
    const beta = D >> 2;
    if (dy > -beta && dy < beta) dy = beta;
  }
  const d2 = dx * dx + dy * dy;
  if (d2 >= D * D) return;
  const dist = isqrt(d2);
  const nx = ((dx * 256) / dist) | 0;
  const ny = ((dy * 256) / dist) | 0;
  const ov = D - dist;
  const px = clampi((ov * nx) >> 9, -st.cap, st.cap);
  const py = clampi((ov * ny) >> 9, -st.cap, st.cap);
  st.px[i] -= px << 4;
  st.py[i] -= py << 4;
  st.px[j] += px << 4;
  st.py[j] += py << 4;
  const vn = ((st.vx[j] - st.vx[i]) * nx + (st.vy[j] - st.vy[i]) * ny) >> 8;
  if (vn < 0) {
    const ux = (nx * vn) >> 9, uy = (ny * vn) >> 9;
    st.vx[i] += ux;
    st.vy[i] += uy;
    st.vx[j] -= ux;
    st.vy[j] -= uy;
  }
}

function contacts(st) {
  for (let i = 0; i < NB - 1; i++) {
    if (!st.act[i]) continue;
    const ri = st.rad[i];
    for (let j = i + 1; j < NB; j++) {
      if (!st.act[j]) continue;
      const rj = st.rad[j];
      contact(st, i, j, 0, ri, 0, rj, true);
      contact(st, i, j, ri + TAGC, TAGR, 0, rj, false);
      contact(st, i, j, 0, ri, rj + TAGC, TAGR, false);
    }
  }
}

function walls(st, k, bounce) {
  const r = st.rad[k];
  const xmin = XL + r, xmax = XR - r, ymin = YT + r, ymax = YB - r - TAGL;
  if (st.px[k] < xmin) {
    st.px[k] = xmin;
    if (st.vx[k] < 0) st.vx[k] = 0;
  } else if (st.px[k] > xmax) {
    st.px[k] = xmax;
    if (st.vx[k] > 0) st.vx[k] = 0;
  }
  if (st.py[k] < ymin) {
    st.py[k] = ymin;
    if (st.vy[k] < 0) st.vy[k] = bounce && st.vy[k] < -60 ? (-st.vy[k] * st.e256) >> 8 : 0;
  } else if (st.py[k] > ymax) {
    st.py[k] = ymax;
    if (st.vy[k] > 0) st.vy[k] = bounce && st.vy[k] > 60 ? (-st.vy[k] * st.e256) >> 8 : 0;
  }
}

function relax(st, passes) {
  for (let p = 0; p < passes; p++) {
    contacts(st);
    for (let k = 0; k < NB; k++) if (st.act[k]) walls(st, k, false);
  }
}

// ---- one tick of the model -----------------------------------------------------------

function tick(st) {
  climate(st);
  for (let i = 0; i < 4; i++) st.ph[i] = (st.ph[i] + ((INC[i] * st.scale) >> 8)) >>> 0;
  for (let i = 4; i < 7; i++) st.ph[i] = (st.ph[i] + INC[i]) >>> 0;
  const rho = st.rho;
  const sy = st.sy;
  const zs = sy * sy >> 10; // z(s) pieces, in 1024ths
  const zeta = 110 + ((1990 * ((zs * (460 + ((563 * sy) >> 10))) >> 10)) >> 10); // damping, 1000ths
  const CL = ((zeta * 3246) / 1000) | 0; // linear drag a tick, Q16
  const jost = 256 - ((sy * 230) >> 10);
  for (let k = 0; k < NB; k++) {
    const rx = rnd(st), ry = rnd(st);
    const live = st.act[k] || st.alpha[k] > 0;
    if (!live) continue;
    // radius and density glide to the new count
    let d = st.radT[k] - st.rad[k];
    st.rad[k] += d > 64 ? d >> 3 : d < -64 ? d >> 3 : d;
    d = st.densT[k] - st.dens[k];
    st.dens[k] += d > 32 ? d >> 5 : d < -32 ? d >> 5 : d;
    const r = st.rad[k];
    const ymin = YT + r, ymax = YB - r - TAGL, hc = ymax - ymin;
    const yn = (((st.py[k] - ymin) * 4096) / hc) | 0;
    const F = clampi(st.dens[k] - rho - (((yn - 2048) * st.gr) >> 8), -12288, 12288);
    let ay = (F * KB) >> 16;
    ay += (((ry >>> 20) % 5) - 2) * ((7 * jost) >> 8);
    let ax = -(((st.px[k] - ((XL + XR) >> 1)) * 18) >> 16);
    ax += (((rx >>> 20) % 13) - 6) * ((18 * jost) >> 8);
    let v = st.vy[k] + ay;
    let av = v < 0 ? -v : v;
    let drag = ((av * CL) >> 16) + ((((av * av) >> 8) * KQ) >> 12);
    drag = drag > av ? av : drag;
    st.vy[k] = clampi(v < 0 ? v + drag : v - drag, -3000, 3000);
    v = st.vx[k] + ax;
    av = v < 0 ? -v : v;
    drag = ((av * (CL + 4096)) >> 16);
    drag = drag > av ? av : drag;
    st.vx[k] = clampi(v < 0 ? v + drag : v - drag, -1200, 1200);
    st.px[k] += st.vx[k];
    st.py[k] += st.vy[k];
    walls(st, k, true);
    // fades
    const a = st.alpha[k] + (st.act[k] ? 12 : -12);
    st.alpha[k] = a < 0 ? 0 : a > 256 ? 256 : a;
  }
  relax(st, 2);
}

// ---- the lab's hooks -----------------------------------------------------------------

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [4, 2, 0.3, 0.06];
  const n = clampi(Math.floor(kv[0] + 0.5), 4, 11);
  st.f256 = Math.floor(clampi(kv[1] * 64, 32, 256));
  st.sp = Math.floor(clampi(kv[2], 0.3, 1.2) * 4096);
  st.sy = Math.floor(clampi(kv[3], 0, 1) * 1024);
  st.e256 = ((1024 - st.sy) * 90) >> 10;
  if (!st.ready) {
    st.ready = true;
    st.rs = rnd32() | 0 || 0x2545f491;
    st.n = n;
    climate(st);
  }
  if (n !== st.n || st.first) {
    st.n = n;
    setN(st, n);
  }
  for (let k = 0; k < NB; k++) st.densT[k] = densOf(st, k, st.n);
  if (st.settle > 0) {
    st.cap = PUSH * 4;
    relax(st, 16);
    st.cap = PUSH;
    st.settle--;
  }
  const us = Math.round(dt * 1e6);
  st.acc += us;
  let steps = 0;
  while (st.acc >= TICK_US) {
    st.acc -= TICK_US;
    if (steps < 8) tick(st);
    steps++;
  }
}

function disc3(fb, p, a, r, g, b) {
  // blend colour onto fb at p by coverage a (0..256)
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  fb.set(SCENE);
  // the liquid, tinted by the room
  {
    const t = st.temp;
    const mR = (170 * (256 - t) + 310 * t) >> 8, mG = (300 * (256 - t) + 232 * t) >> 8, mB = (300 * (256 - t) + 150 * t) >> 8;
    const aR = (0 * (256 - t) + 30 * t) >> 8, aG = (12 * (256 - t) + 12 * t) >> 8, aB = (16 * (256 - t) + 0 * t) >> 8;
    for (let y = 11; y < 113; y++) {
      let p = (y * W + 20) * 3;
      for (let x = 20; x < 44; x++, p += 3) {
        const r = ((SCENE[p] * mR) >> 8) + aR, g = ((SCENE[p + 1] * mG) >> 8) + aG, b = ((SCENE[p + 2] * mB) >> 8) + aB;
        fb[p] = r > 255 ? 255 : r;
        fb[p + 1] = g > 255 ? 255 : g;
        fb[p + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // tags and bulbs
  for (let k = 0; k < NB; k++) {
    const al = st.alpha[k];
    if (!al) continue;
    const cx = st.px[k] >> 4, cy = st.py[k] >> 4, r8 = st.rad[k] >> 4;
    // the tag
    {
      const lx = cx >> 8;
      const yb = (cy + r8) >> 8;
      for (let y = yb - 1; y < yb + 3; y++) {
        const p = (y * W + lx) * 3;
        disc3(fb, p, (al * 220) >> 8, 150, 162, 186);
      }
      const tcy = cy + r8 + (TAGC >> 4);
      const tr = TAGR >> 4;
      const inv = ((8 << 16) / tr) | 0;
      for (let y = (tcy >> 8) - 3; y <= (tcy >> 8) + 3; y++)
        for (let x = (cx >> 8) - 3; x <= (cx >> 8) + 3; x++) {
          const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - tcy;
          const d2 = dx * dx + dy * dy;
          const sd = (((tr * tr - d2) >> 4) * inv) >> 16;
          let cov = sd + 128;
          cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
          if (!cov) continue;
          cov = (cov * al) >> 8;
          let s = 205 + ((-dx - dy) >> 3);
          if (sd < 60) s = (s * (190 + sd)) >> 8;
          s = clampi(s, 40, 255);
          const hx = dx + 150, hy = dy + 150;
          let hh = 80000 - (hx * hx + hy * hy);
          hh = hh < 0 ? 0 : hh >> 8;
          hh = hh > 255 ? 255 : hh;
          const rr = ((s * 190) >> 8), gg = ((s * 200) >> 8), bb = ((s * 220) >> 8);
          disc3(fb, (y * W + x) * 3, cov, rr + (((255 - rr) * hh) >> 8), gg + (((255 - gg) * hh) >> 8), bb + (((255 - bb) * hh) >> 8));
        }
    }
    // the bulb
    const col = JEWEL[(k * 5) % 6];
    const inv = ((8 << 16) / r8) | 0;
    const kq = (1048576 / r8) | 0;
    const xa = ((cx - r8) >> 8) - 1, xb = ((cx + r8) >> 8) + 1;
    const ya = ((cy - r8) >> 8) - 1, yb2 = ((cy + r8) >> 8) + 1;
    for (let y = ya; y <= yb2; y++)
      for (let x = xa; x <= xb; x++) {
        const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
        const d2 = dx * dx + dy * dy;
        const sd = (((r8 * r8 - d2) >> 4) * inv) >> 16;
        let cov = sd + 128;
        cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
        if (!cov) continue;
        cov = (cov * al) >> 8;
        const ui = clampi(16 + ((dx * kq) >> 16), 0, 32), vi = clampi(16 + ((dy * kq) >> 16), 0, 32);
        const ix = vi * 33 + ui;
        const B = SPH_B[ix], Hh = SPH_H[ix], Rm = SPH_R[ix];
        let rr = (col[0] * B) >> 8, gg = (col[1] * B) >> 8, bb = (col[2] * B) >> 8;
        // the inverted lamp, warm
        if (Rm) {
          rr += (((220 + (col[0] >> 2)) - rr) * Rm) >> 8;
          gg += (((190 + (col[1] >> 2)) - gg) * Rm) >> 8;
          bb += (((120 + (col[2] >> 2)) - bb) * Rm) >> 8;
          rr = rr > 255 ? 255 : rr;
          gg = gg > 255 ? 255 : gg;
          bb = bb > 255 ? 255 : bb;
        }
        rr += ((255 - rr) * Hh) >> 8;
        gg += ((255 - gg) * Hh) >> 8;
        bb += ((255 - bb) * Hh) >> 8;
        disc3(fb, (y * W + x) * 3, cov, rr, gg, bb);
      }
  }
  // the reflections on the glass, over everything
  for (let i = 0; i < 4; i++) {
    const x = GX[i];
    for (let y = 10; y < 115; y++) {
      const a = GLOSS[i * H + y];
      if (!a) continue;
      const p = (y * W + x) * 3;
      fb[p] += ((255 - fb[p]) * a) >> 8;
      fb[p + 1] += ((255 - fb[p + 1]) * a) >> 8;
      fb[p + 2] += ((255 - fb[p + 2]) * a) >> 8;
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
