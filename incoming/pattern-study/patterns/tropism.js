// ===== Patternflow pattern =====
// Title:   Tropism
// Family:  tropism
// Idea:    A side cut through a bed of earth under a lamp in which seedlings steer by what they sense, each root sinking with gravity and bending toward the teal pockets of water it drinks dry, each shoot rising against gravity and leaning to the lamp, both swaying in a slow nutation, until the plant stands, withers to straw and gives its place to a new seed.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: tropisms of seedlings as plant physiologists describe them: gravitropism and phototropism, and the nutation Charles and Francis Darwin recorded in "The Power of Movement in Plants" (1880, year from memory); hydrotropism of roots toward moisture, shown in pea roots by Darwin's circle and by Eapen and others in the 2000s (from memory); the steering of each tip, the moisture field and the drawing are original, pattern round 344
// Round:   344
// ===============================
// @matrix 64x128
// @knobs Lamp=-1..1, Thirst=0..4, Gravity=-1..1, Seeds=-1..1
//
// Knob 1: Lamp. Where the lamp hangs, from far left at -1 through overhead at 0, the opening, to far right at 1, on an arc that ends at the sky's side 26 LED down. The glow, the lamp's own disc and the light that rims the soil move with it, and every shoot leans toward it: the pull of the lamp on a growing tip balances gravity's pull, so at 0 shoots stand nearly straight (the ones at the edges tip a little in) and at +-1 they lean 30 to 60 degrees. The shoots already standing re-aim in 10 to 20 s, the leaves on the lamp's side shine and the others darken.
// Knob 2: Thirst. How strongly roots turn toward water, and how fast they drink, 0 to 4, opening 2. At 0 a root ignores the pockets and falls straight down under gravity (still swaying), and the pockets stay full. Raised, tips turn along the moisture gradient to the nearest pocket, side roots branch toward the wetter side, a tip slows where it is wet and bends back when it leaves, so roots tangle inside a pocket and drain it from the roots out; at 4 they drink twice as fast as at 2 and the pockets shrink and run dry, and the roots go searching.
// Knob 3: Gravity. How sharply every growing part feels the vertical, 0 to 3, opening 1.6. At 0 nothing knows which way is down: roots wander toward water and shoots point straight at the lamp. At 1.6 roots hang in lazy curves and shoots lean to the lamp. At 3 roots drop straight and shoots stand upright whatever the lamp does. Shoots already standing straighten or tilt within seconds.
// Knob 4: Seeds. How many plants stand in the bed at once, from 3 at -1 to 21 at 1 (8 at the opening 0.06). A seed is sown after a pause of 1 to 4 s whenever the count is short, so more seeds raise a thicket whose roots share the same pockets and whose tall shoots shade the short ones; fewer leave a sparse bed with room for each root. Lowering the knob withers the oldest standing plants.
//
// The picture. Rows 0 to 39 are a dusk sky, violet at the top and warm at the horizon, with the lamp's amber glow added to it. Below is soil, a dark umber with strata a little lighter, ochre specks and eight grey stones; the surface has a gentle swell of one or two rows. Five pockets of water, teal soft lenses 12 to 22 LED wide, lie in the soil. Each rises over 14 s, holds for 50 to 180 s, fades and starts again somewhere else. Moisture is a field of 2 LED cells that follows the pockets slowly (about 48 s to fill, 12 to dry) and spreads a little, and the roots sense a blurred copy of it.
// The plants. A seed is sown at the surface where the bed is emptiest. The root comes first, cream with a pink tip, then after 3 s the shoot, lime at the tip and deep green below, with a pair of cotyledons a third of the way up and pairs of leaves above. A tip grows 1.5 LED at a time and its heading turns under gravity (sine of the angle to the vertical), the moisture gradient (roots) or the lamp (shoots), a slow sway of its own period (11 to 23 s), and the stones, which it slides round. Side roots leave the main root at about 5, 10 and 15 nodes, toward the wet side. A shoot is a chain of headings, the oldest stiffest, so a plant keeps bending to the lamp and the vertical after it has stopped growing. After 45 to 85 s of growth a plant stands for 25 to 115 s, then withers for 22 to 42 s: colours go to straw, the shoot droops and the whole plant fades out. When the picture opens the bed has been run 150 s ahead, so plants of every age stand in it.
//
// The device twin, tropism.h, draws the same frames: positions and headings are 32-bit fixed point stepped 32 times a second, the sine is a table of integers, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const SURF = 40; // the first row of soil on average
const GW = 32, GH = 44, GN = GW * GH; // the moisture grid, 2 LED a cell
const CW = 8, CH = 11, CN = CW * CH; // the coarse field roots sense, 8 LED a cell
const MAXP = 18; // plants at most
const NPK = 5; // pockets
const NST = 8; // stones
const SN = 30; // shoot segments at most
const NR = 110; // nodes of one plant's roots: a main root of 44 and three side roots of 22
const BOFF = [0, 44, 66, 88];
const BCAP = [44, 22, 22, 22];
const DSQ = 1536; // a node every 1.5 LED, Q10
const TICK_US = 31250; // 32 ticks a second
const PRE_TICKS = 4800;
const PRE_SPAN = 4160;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rmod = (n) => rnd32() % n;

// sine in Q14, 1024 steps a turn: a parabola lifted by the 0.225 correction, integers only so the twin's table is the same table
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) {
  const h = i & 511, t = (h * (512 - h)) >> 2;
  const y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
  SIN[i] = i < 512 ? y : -y;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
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
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (e0, e1, x) => {
  // smoothstep of x between e0 and e1, 0..256
  const t = clampi(((x - e0) * 256 / (e1 - e0)) | 0, 0, 256);
  return (t * t * (768 - 2 * t)) >> 16;
};
const hash2 = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
};
const vnoise = (x, y, cw, ch, sd) => {
  const ix = (x / cw) | 0, iy = (y / ch) | 0;
  let fx = (((x % cw) * 256) / cw) | 0, fy = (((y % ch) * 256) / ch) | 0;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash2(ix + sd, iy) & 255, b = hash2(ix + 1 + sd, iy) & 255;
  const c = hash2(ix + sd, iy + 1) & 255, d = hash2(ix + 1 + sd, iy + 1) & 255;
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
};

// piecewise-linear colour stops: [position, r, g, b]
function ramp(out, n, stops) {
  for (let i = 0; i < n; i++) {
    let s = 0;
    while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1];
    const span = b[0] - a[0], d = clampi(i - a[0], 0, span);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * d / span) | 0);
  }
}

// the sky, row by row, dusk violet going to a warm band at the horizon
const SKY = new Uint8Array(46 * 3);
ramp(SKY, 46, [[0, 20, 12, 46], [20, 44, 24, 78], [36, 92, 46, 90], [45, 112, 58, 90]]);
// the lamp's glow, added to the sky, by the squared distance as a share of the glow's radius squared
const GLOW = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const e = ((256 - i) * (256 - i)) >> 8, e2 = (e * e) >> 8, c = (e2 * e) >> 8;
  GLOW[i * 3] = Math.min(255, ((e2 * 230) >> 8) + ((e * 50) >> 8) + ((c * 80) >> 8));
  GLOW[i * 3 + 1] = Math.min(255, ((e2 * 120) >> 8) + ((e * 16) >> 8) + ((c * 110) >> 8));
  GLOW[i * 3 + 2] = Math.min(255, ((e2 * 28) >> 8) + ((e * 10) >> 8) + ((c * 90) >> 8));
}
// soil by level: umber, chocolate, ochre
const SOILC = new Uint8Array(256 * 3);
ramp(SOILC, 256, [[0, 14, 9, 8], [60, 34, 22, 17], [90, 52, 34, 24], [130, 84, 57, 34], [190, 130, 95, 50], [255, 178, 140, 72]]);
// water by wetness: a share to mix in, and its colour
const WA = new Uint8Array(256), WCOL = new Uint8Array(256 * 3);
for (let m = 0; m < 256; m++) {
  WA[m] = (ss(8, 170, m) * 210) >> 8;
  WCOL[m * 3] = 8 + ((m * 70) >> 8);
  WCOL[m * 3 + 1] = 64 + ((m * 140) >> 8);
  WCOL[m * 3 + 2] = 84 + ((m * 120) >> 8);
}
// a shoot by its height: pale at the soil, deep green, lime at the tip
const SHC = new Uint8Array(256 * 3);
ramp(SHC, 256, [[0, 176, 212, 150], [40, 64, 152, 72], [100, 36, 128, 52], [200, 96, 190, 60], [255, 168, 232, 84]]);
// how freely a segment of the shoot bends, by how far it is from the tip, Q8
const FLEX = new Int16Array(SN + 2);
for (let d = 0; d < SN + 2; d++) FLEX[d] = d <= 1 ? 256 : d >= 16 ? 38 : 38 + ((218 * (16 - d) / 15) | 0);

// the soil's level at each LED, from value noise and strata; the surface row of each column
const SURFROW = new Int16Array(W);
for (let x = 0; x < W; x++) SURFROW[x] = SURF + (((SIN[(x * 13 + 100) & 1023] * 2 + SIN[(x * 5 + 300) & 1023]) * 3) >> 16);
const SOIL = new Uint8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dep = y - SURFROW[x];
    if (dep < 0) continue;
    let v = 100 + (((vnoise(x + 40, y + 40, 7, 5, 11) - 128) * 40) >> 8) + (((vnoise(x + 40, y + 40, 3, 3, 23) - 128) * 24) >> 8) - ((dep * 22) >> 8);
    const warp = SIN[(x * 11 + 70) & 1023] >> 11;
    const band = SIN[(((y + warp) * 61) + 30) & 1023];
    if (band > 12000) v += ((band - 12000) * 22) >> 12;
    if (dep < 2) v += 26 - dep * 10;
    if (((hash2(x * 7 + 3, y * 13 + 5) >>> 8) & 255) > 250) v += 38;
    SOIL[y * W + x] = clampi(v, 0, 255);
  }

function newState() {
  return {
    ready: false, pre: false, acc: 0, tick: 0,
    lq: 0, th: 512, gq: 410, uq: 543,
    lampX: 512, lampY: 96, sinv: 0, kGR: 0, kGS: 0, kHT: 0, drink: 0, nTarget: 8, sowWait: 0,
    fb: new Uint8Array(W * H * 3),
    M: new Int16Array(GN), S: new Int16Array(CN), A: new Int16Array(CN),
    // stones, Q8
    scx: new Int32Array(NST), scy: new Int32Array(NST), srad: new Int32Array(NST),
    // pockets
    pcx: new Int16Array(NPK), pcy: new Int16Array(NPK), prx: new Int16Array(NPK), pry: new Int16Array(NPK),
    pstr: new Int32Array(NPK), pph: new Uint8Array(NPK), pt: new Int32Array(NPK), pdur: new Int32Array(NPK),
    // plants
    act: new Uint8Array(MAXP), bx: new Int32Array(MAXP), by: new Int32Array(MAXP),
    age: new Int32Array(MAXP), ph: new Int32Array(MAXP), tg: new Int32Array(MAXP), ts: new Int32Array(MAXP), tw: new Int32Array(MAXP),
    nrr: new Uint32Array(MAXP), nphr: new Uint32Array(MAXP), nrs: new Uint32Array(MAXP), nphs: new Uint32Array(MAXP),
    side: new Int8Array(MAXP), shade: new Int16Array(MAXP),
    sn: new Uint8Array(MAXP), stgt: new Uint8Array(MAXP), c0: new Uint8Array(MAXP), sgrow: new Uint8Array(MAXP),
    sh: new Int32Array(MAXP), sfrac: new Int32Array(MAXP),
    shd: new Int32Array(MAXP * SN), sai: new Uint16Array(MAXP * (SN + 1)),
    sxq: new Int16Array(MAXP * (SN + 2)), syq: new Int16Array(MAXP * (SN + 2)), stx: new Int32Array(MAXP), sty: new Int32Array(MAXP),
    plx: new Int16Array(MAXP), ply: new Int16Array(MAXP),
    lcnt: new Uint8Array(MAXP), lnode: new Uint8Array(MAXP * 4), lborn: new Int32Array(MAXP * 4),
    bact: new Uint8Array(MAXP * 4), bn: new Uint8Array(MAXP * 4), bmax: new Uint8Array(MAXP * 4),
    btx: new Int32Array(MAXP * 4), bty: new Int32Array(MAXP * 4), bang: new Int32Array(MAXP * 4), bacc: new Int32Array(MAXP * 4),
    latN: new Uint8Array(MAXP), latAt: new Uint8Array(MAXP * 3),
    rnx: new Uint16Array(MAXP * NR), rny: new Uint16Array(MAXP * NR),
  };
}

export function setup(params) {
  params.st = newState();
}

// ---- the world -----------------------------------------------------------------

function placePocket(st, k) {
  let bestD = -1, bx = 0, by = 0;
  for (let t = 0; t < 6; t++) {
    const cx = 8 + rmod(48), cy = SURF + 16 + rmod(60);
    let d = 1 << 20;
    for (let j = 0; j < NPK; j++) {
      if (j === k) continue;
      const dx = cx - st.pcx[j], dy = (cy - st.pcy[j]) * 2;
      const e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bestD) {
      bestD = d;
      bx = cx;
      by = cy;
    }
  }
  st.pcx[k] = bx;
  st.pcy[k] = by;
  st.prx[k] = 6 + rmod(6);
  st.pry[k] = 3 + rmod(3);
}

function initWorld(st) {
  // stones, spread apart
  for (let i = 0; i < NST; i++) {
    let x = 0, y = 0;
    for (let t = 0; t < 8; t++) {
      x = 6 + rmod(52);
      y = SURF + 10 + rmod(74);
      let ok = true;
      for (let j = 0; j < i; j++) {
        const dx = x - (st.scx[j] >> 8), dy = y - (st.scy[j] >> 8);
        if (dx * dx + dy * dy < 400) ok = false;
      }
      if (ok) break;
    }
    st.scx[i] = x * 256 + 128;
    st.scy[i] = y * 256 + 128;
    st.srad[i] = 480 + rmod(400);
  }
  // pockets, full, each part way through its life
  for (let k = 0; k < NPK; k++) {
    st.pcx[k] = -100;
    st.pcy[k] = -100;
  }
  for (let k = 0; k < NPK; k++) {
    placePocket(st, k);
    st.pph[k] = 1;
    st.pstr[k] = 65280;
    st.pdur[k] = (50 + rmod(130)) * 32;
    st.pt[k] = rmod(st.pdur[k]);
  }
  fieldStep(st, true);
}

// every 8 ticks: the pockets live, the moisture follows them, spreads, and the coarse field the roots sense is rebuilt
function fieldStep(st, fill) {
  const M = st.M;
  for (let k = 0; k < NPK; k++) {
    const ph = st.pph[k];
    if (ph === 0) {
      st.pstr[k] += 1166;
      if (st.pstr[k] >= 65280) {
        st.pstr[k] = 65280;
        st.pph[k] = 1;
        st.pt[k] = 0;
        st.pdur[k] = (50 + rmod(130)) * 32;
      }
    } else if (ph === 1) {
      st.pt[k] += 8;
      if (st.pt[k] >= st.pdur[k]) st.pph[k] = 2;
    } else {
      st.pstr[k] -= 1166;
      if (st.pstr[k] <= 0) {
        st.pstr[k] = 0;
        placePocket(st, k);
        st.pph[k] = 0;
      }
    }
  }
  for (let cy = 0; cy < GH; cy++)
    for (let cx = 0; cx < GW; cx++) {
      const px = cx * 2 + 1, py = SURF + cy * 2 + 1;
      let T = 0;
      for (let k = 0; k < NPK; k++) {
        const dx = px - st.pcx[k], dy = py - st.pcy[k];
        const rx = st.prx[k], ry = st.pry[k];
        if (dx > rx || dx < -rx || dy > ry || dy < -ry) continue;
        const q = 256 - ((dx * dx * 256 / (rx * rx)) | 0) - ((dy * dy * 256 / (ry * ry)) | 0);
        if (q <= 0) continue;
        const v = (q * st.pstr[k]) >> 16;
        if (v > T) T = v;
      }
      const i = cy * GW + cx, T16 = T << 4, d = T16 - M[i];
      if (fill) M[i] = T16;
      else if (d > 0) M[i] += ((d + 63) / 64) | 0;
      else if (d < 0) M[i] -= ((-d + 31) / 32) | 0;
    }
  if (!fill) {
    // a little spreading, rows down then up so no side is favoured
    for (let cy = 0; cy < GH; cy++)
      for (let cx = 0; cx < GW; cx++) {
        const i = cy * GW + cx, m = M[i];
        const a = cx > 0 ? M[i - 1] : m, b = cx < GW - 1 ? M[i + 1] : m, c = cy > 0 ? M[i - GW] : m, e = cy < GH - 1 ? M[i + GW] : m;
        const v = m + ((a + b + c + e - 4 * m + 64) >> 7);
        M[i] = v < 0 ? 0 : v;
      }
  }
  // the coarse field: the mean of 4 by 4 cells, blurred
  const S = st.S, A = st.A;
  for (let cy = 0; cy < CH; cy++)
    for (let cx = 0; cx < CW; cx++) {
      let s = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += M[(cy * 4 + j) * GW + cx * 4 + i];
      S[cy * CW + cx] = s >> 4;
    }
  for (let pass = 0; pass < 8; pass++) {
    for (let cy = 0; cy < CH; cy++)
      for (let cx = 0; cx < CW; cx++) {
        const i = cy * CW + cx, m = S[i];
        const a = cx > 0 ? S[i - 1] : m, b = cx < CW - 1 ? S[i + 1] : m, c = cy > 0 ? S[i - CW] : m, e = cy < CH - 1 ? S[i + CW] : m;
        A[i] = (m * 4 + a + b + c + e) >> 3;
      }
    for (let i = 0; i < CN; i++) S[i] = A[i];
  }
}

// the coarse moisture at a point (Q10 LED), Q4
function sampS(st, x, y) {
  const S = st.S;
  const gx = ((x >> 2) - 1024) >> 3, gy = ((y >> 2) - SURF * 256 - 1024) >> 3;
  const cx = gx >> 8, fx = gx & 255, cy = gy >> 8, fy = gy & 255;
  const x0 = clampi(cx, 0, CW - 1), x1 = clampi(cx + 1, 0, CW - 1), y0 = clampi(cy, 0, CH - 1), y1 = clampi(cy + 1, 0, CH - 1);
  const a = S[y0 * CW + x0], b = S[y0 * CW + x1], c = S[y1 * CW + x0], d = S[y1 * CW + x1];
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function drinkAt(st, x, y, dr) {
  const cx = x >> 11, cy = ((y >> 10) - SURF) >> 1;
  if (cx < 0 || cx >= GW || cy < 0 || cy >= GH) return;
  const M = st.M, i = cy * GW + cx, h = dr >> 1;
  M[i] = M[i] > dr ? M[i] - dr : 0;
  if (cx > 0) M[i - 1] = M[i - 1] > h ? M[i - 1] - h : 0;
  if (cx < GW - 1) M[i + 1] = M[i + 1] > h ? M[i + 1] - h : 0;
  if (cy > 0) M[i - GW] = M[i - GW] > h ? M[i - GW] - h : 0;
  if (cy < GH - 1) M[i + GW] = M[i + GW] > h ? M[i + GW] - h : 0;
}

// ---- plants --------------------------------------------------------------------

function sow(st) {
  let p = -1;
  for (let i = 0; i < MAXP; i++)
    if (!st.act[i]) {
      p = i;
      break;
    }
  if (p < 0) return;
  // the emptiest of five places along the surface
  let bestD = -1, bx = 0;
  for (let t = 0; t < 5; t++) {
    const x = 3 * 256 + rmod(58 * 256);
    let d = 1 << 20;
    for (let j = 0; j < MAXP; j++) {
      if (!st.act[j]) continue;
      let e = st.bx[j] - x;
      if (e < 0) e = -e;
      if (e < d) d = e;
    }
    if (d > bestD) {
      bestD = d;
      bx = x;
    }
  }
  const row = SURFROW[bx >> 8];
  st.bx[p] = bx;
  st.by[p] = row * 256;
  st.act[p] = 1;
  st.age[p] = 0;
  st.ph[p] = 0;
  st.tg[p] = (60 + rmod(40)) * 32;
  st.ts[p] = (25 + rmod(90)) * 32;
  st.tw[p] = (22 + rmod(20)) * 32;
  st.nrr[p] = (22 + rmod(25)) << 18;
  st.nphr[p] = rnd32();
  st.nrs[p] = (22 + rmod(25)) << 18;
  st.nphs[p] = rnd32();
  st.side[p] = rnd32() & 1 ? 1 : -1;
  st.shade[p] = 0;
  const stgt = 14 + rmod(7);
  st.stgt[p] = stgt;
  st.c0[p] = (stgt * 5) >> 4;
  st.sn[p] = 0;
  st.sgrow[p] = 1;
  st.sh[p] = (512 + ((rmod(64)) - 32)) * 256;
  st.sfrac[p] = 0;
  st.lcnt[p] = 0;
  st.stx[p] = bx * 4;
  st.sty[p] = row * 1024;
  st.sxq[p * (SN + 2)] = bx;
  st.syq[p * (SN + 2)] = row * 256;
  st.plx[p] = 0;
  st.ply[p] = -16384;
  for (let b = 0; b < 4; b++) {
    const bi = p * 4 + b;
    st.bact[bi] = 0;
    st.bn[bi] = 0;
  }
  const bi = p * 4;
  st.bact[bi] = 1;
  st.bn[bi] = 1;
  st.bmax[bi] = 36 + rmod(9);
  st.btx[bi] = bx * 4;
  st.bty[bi] = (row + 1) * 1024;
  st.bang[bi] = (rmod(100) - 50) * 256;
  st.bacc[bi] = 0;
  st.rnx[p * NR] = bx;
  st.rny[p * NR] = (row + 1) * 256;
  st.latN[p] = 0;
  st.latAt[p * 3] = 7 + rmod(3);
  st.latAt[p * 3 + 1] = 13 + rmod(3);
  st.latAt[p * 3 + 2] = 19 + rmod(3);
}

function spawnLat(st, p) {
  const k = st.latN[p], b = k + 1, bi = p * 4 + b, mi = p * 4;
  const tx = st.btx[mi], ty = st.bty[mi];
  const diff = sampS(st, tx + 10240, ty) - sampS(st, tx - 10240, ty);
  let dir;
  if (diff > 64) dir = 1;
  else if (diff < -64) dir = -1;
  else dir = rnd32() & 1 ? 1 : -1;
  st.latN[p] = k + 1;
  st.bact[bi] = 1;
  st.bn[bi] = 1;
  st.bmax[bi] = 7 + rmod(10) + (st.th >> 7);
  st.btx[bi] = tx;
  st.bty[bi] = ty;
  st.bang[bi] = (st.bang[mi] + dir * (150 + rmod(60)) * 256) & 0x3ffff;
  st.bacc[bi] = 0;
  st.rnx[p * NR + BOFF[b]] = tx >> 2;
  st.rny[p * NR + BOFF[b]] = ty >> 2;
}

function rootTip(st, p, b) {
  const bi = p * 4 + b;
  let tx = st.btx[bi], ty = st.bty[bi], a = st.bang[bi];
  const bn = st.bn[bi], bmax = st.bmax[bi];
  let ai = (a >> 8) & 1023;
  const hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
  const gr = b === 0 ? st.kGR : (st.kGR * 140) >> 8;
  let da = -((gr * hx) >> 14);
  if (st.th > 0) {
    const gx = sampS(st, tx + 3072, ty) - sampS(st, tx - 3072, ty);
    const gy = sampS(st, tx, ty + 3072) - sampS(st, tx, ty - 3072);
    let cr = (gx * hy - gy * hx) >> 14;
    cr = clampi(cr, -512, 512);
    da += (st.kHT * cr) >> 9;
  }
  da += (112 * SIN[((st.nphr[p] + b * 0x55555555) >>> 22) & 1023]) >> 14;
  // stones
  for (let i = 0; i < NST; i++) {
    const ri = st.srad[i] + 1024;
    const dx = (tx >> 2) - st.scx[i], dy = (ty >> 2) - st.scy[i];
    if (dx > ri || dx < -ri || dy > ri || dy < -ri) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 >= ri * ri) continue;
    let dist = isqrt(d2);
    if (dist < 1) dist = 1;
    if (((dx * hx + dy * hy) >> 14) < 0) {
      const w = (ri - dist) >> 2;
      da += ((dx * hy - dy * hx) >> 14) >= 0 ? (1760 * w) >> 8 : -((1760 * w) >> 8);
    }
    const rr = st.srad[i] + 96;
    if (dist < rr) {
      tx = (st.scx[i] + ((dx * rr / dist) | 0)) * 4;
      ty = (st.scy[i] + ((dy * rr / dist) | 0)) * 4;
    }
  }
  a = (a + da) & 0x3ffff;
  ai = (a >> 8) & 1023;
  // speed: slower toward the end of its length and where it is wet
  let sp = b === 0 ? 52 : 40;
  sp = (sp * (256 - ((bn * 80 / bmax) | 0))) >> 8;
  const wet = sampS(st, tx, ty) >> 4;
  sp = (sp * (256 - ((wet * 140) >> 8))) >> 8;
  tx += (SIN[ai] * sp) >> 14;
  ty += (SIN[(ai + 256) & 1023] * sp) >> 14;
  // the surface, the walls and the floor
  const top = (SURFROW[clampi(tx >> 10, 0, W - 1)] + 2) * 1024;
  if (ty < top) {
    ty = top;
    if (SIN[(ai + 256) & 1023] < 0) a = (131072 - a) & 0x3ffff;
  }
  if (tx < 1536) {
    tx = 1536;
    if (SIN[ai] < 0) a = (262144 - a) & 0x3ffff;
  } else if (tx > 62464) {
    tx = 62464;
    if (SIN[ai] > 0) a = (262144 - a) & 0x3ffff;
  }
  st.btx[bi] = tx;
  st.bty[bi] = ty;
  st.bang[bi] = a;
  let acc = st.bacc[bi] + sp;
  if (acc >= DSQ) {
    acc -= DSQ;
    const n = bn;
    st.rnx[p * NR + BOFF[b] + n] = tx >> 2;
    st.rny[p * NR + BOFF[b] + n] = ty >> 2;
    st.bn[bi] = n + 1;
    if (n + 1 >= bmax || n + 1 >= BCAP[b] || ty > 126 * 1024) st.bact[bi] = 2;
    if (b === 0 && st.latN[p] < 1 + (st.th >= 256 ? 1 : 0) + (st.th >= 640 ? 1 : 0) && n + 1 === st.latAt[p * 3 + st.latN[p]]) spawnLat(st, p);
  }
  st.bacc[bi] = acc;
}

// the shoot: flex every segment, grow the tip, then lay the segments out from the base
function shootStep(st, p, grow) {
  const base = p * SN;
  let sn = st.sn[p];
  const lx = st.plx[p], ly = st.ply[p];
  const lf = 256 - st.shade[p];
  for (let i = 0; i < sn; i++) {
    const a = st.shd[base + i], ai = (a >> 8) & 1023;
    const hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
    const ca = (lx * hy - ly * hx) >> 14;
    const d = sn - i;
    const f = FLEX[d];
    const da = ((-((st.kGS * SIN[(ai - 512) & 1023]) >> 14) + ((((380 * ca) >> 14) * lf) >> 8)) * f) >> 8;
    st.shd[base + i] = (a + da) & 0x3ffff;
  }
  st.nphs[p] = (st.nphs[p] + st.nrs[p]) >>> 0;
  if (grow && st.sgrow[p]) {
    const a = st.sh[p], ai = (a >> 8) & 1023;
    const hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
    const ca = (lx * hy - ly * hx) >> 14;
    const da = -((st.kGS * SIN[(ai - 512) & 1023]) >> 14) + ((((380 * ca) >> 14) * lf) >> 8) + ((64 * SIN[st.nphs[p] >>> 22]) >> 14);
    st.sh[p] = (a + da) & 0x3ffff;
    if (st.ph[p] > 96) {
      let sp = 26;
      sp = (sp * (256 - ((sn * 100 / st.stgt[p]) | 0))) >> 8;
      sp = (sp * (256 + (st.shade[p] >> 1))) >> 8;
      let f = st.sfrac[p] + sp;
      if (f >= DSQ) {
        f -= DSQ;
        st.shd[base + sn] = st.sh[p];
        sn++;
        st.sn[p] = sn;
        if (sn === st.c0[p] || (sn > st.c0[p] && (sn - st.c0[p]) % 4 === 0 && st.lcnt[p] < 3 && sn <= st.stgt[p] - 2)) {
          const j = st.lcnt[p];
          st.lnode[p * 4 + j] = sn;
          st.lborn[p * 4 + j] = st.tick;
          st.lcnt[p] = j + 1;
        }
        if (sn >= st.stgt[p]) {
          st.sgrow[p] = 0;
          f = 0;
        }
      }
      st.sfrac[p] = f;
    }
  }
  // lay out
  let x = st.bx[p] * 4, y = st.by[p] * 4;
  const o = p * (SN + 2);
  const wq = st.act[p] === 3 ? Math.min(256, ((st.ph[p] * 256) / st.tw[p]) | 0) : 0;
  const stg = st.stgt[p], sd = st.side[p];
  st.sxq[o] = x >> 2;
  st.syq[o] = y >> 2;
  for (let i = 0; i < sn; i++) {
    let a = st.shd[base + i];
    if (wq > 0) {
      const t = (((i + 1) * 256) / stg) | 0, t2 = (t * t) >> 8;
      a += sd * ((((t2 * wq) >> 8) * 330));
    }
    const ai = (a >> 8) & 1023;
    st.sai[p * (SN + 1) + i] = ai;
    x += (SIN[ai] * DSQ) >> 14;
    y += (SIN[(ai + 256) & 1023] * DSQ) >> 14;
    st.sxq[o + i + 1] = x >> 2;
    st.syq[o + i + 1] = y >> 2;
  }
  let a = st.sh[p];
  if (wq > 0) {
    const t = (((sn + 1) * 256) / stg) | 0, t2 = (t * t) >> 8;
    a += sd * ((((t2 * wq) >> 8) * 330));
  }
  const ai = (a >> 8) & 1023;
  st.sai[p * (SN + 1) + sn] = ai;
  if (st.sgrow[p]) {
    x += (SIN[ai] * st.sfrac[p]) >> 14;
    y += (SIN[(ai + 256) & 1023] * st.sfrac[p]) >> 14;
  }
  st.stx[p] = x;
  st.sty[p] = y;
  // the direction to the lamp from the tip
  const dx = st.lampX - (st.bx[p] >> 4), dy = st.lampY - (st.by[p] >> 4);
  let len = isqrt(dx * dx + dy * dy);
  if (len < 1) len = 1;
  st.plx[p] = ((dx * 16384) / len) | 0;
  st.ply[p] = ((dy * 16384) / len) | 0;
}

function stepPlant(st, p) {
  const act = st.act[p];
  st.age[p]++;
  st.ph[p]++;
  if (act === 1) {
    st.nphr[p] = (st.nphr[p] + st.nrr[p]) >>> 0;
    let live = 0;
    for (let b = 0; b < 4; b++) {
      const bi = p * 4 + b;
      if (st.bact[bi] === 1) {
        rootTip(st, p, b);
        live++;
      }
      if (st.bact[bi] && st.th > 0) drinkAt(st, st.btx[bi], st.bty[bi], st.drink);
    }
    shootStep(st, p, true);
    if ((live === 0 && !st.sgrow[p]) || st.ph[p] >= st.tg[p]) {
      st.act[p] = 2;
      st.ph[p] = 0;
      for (let b = 0; b < 4; b++) if (st.bact[p * 4 + b] === 1) st.bact[p * 4 + b] = 2;
      st.sgrow[p] = 0;
    }
  } else if (act === 2) {
    for (let b = 0; b < 4; b++) {
      const bi = p * 4 + b;
      if (st.bact[bi] && st.th > 0) drinkAt(st, st.btx[bi], st.bty[bi], st.drink);
    }
    shootStep(st, p, false);
    if (st.ph[p] >= st.ts[p]) {
      st.act[p] = 3;
      st.ph[p] = 0;
    }
  } else {
    shootStep(st, p, false);
    if (st.ph[p] >= st.tw[p]) st.act[p] = 0;
  }
}

function tick(st) {
  st.tick++;
  for (let p = 0; p < MAXP; p++) if (st.act[p]) stepPlant(st, p);
  if ((st.tick & 7) === 0) fieldStep(st, false);
  if ((st.tick & 7) === 4) {
    // a taller neighbour within 10 LED takes light
    for (let p = 0; p < MAXP; p++) {
      if (!st.act[p]) continue;
      let sh = 0;
      for (let q = 0; q < MAXP; q++) {
        if (q === p || !st.act[q] || st.sty[p] - st.sty[q] < 4096) continue;
        let dx = st.stx[p] - st.stx[q];
        if (dx < 0) dx = -dx;
        if (dx < 10240) sh += ((10240 - dx) * 26) >> 10;
      }
      st.shade[p] = sh > 150 ? 150 : sh;
    }
  }
  let alive = 0;
  for (let p = 0; p < MAXP; p++) if (st.act[p]) alive++;
  if (st.sowWait > 0) st.sowWait--;
  else if (alive < st.nTarget && !st.pre) {
    sow(st);
    st.sowWait = (1 + rmod(4)) * 32;
  }
  if ((st.tick & 31) === 0 && alive > st.nTarget) {
    // too many: the oldest plant that is standing withers early
    let o = -1, oa = -1;
    for (let p = 0; p < MAXP; p++) if (st.act[p] === 2 && st.age[p] > oa) {
      oa = st.age[p];
      o = p;
    }
    if (o >= 0) {
      st.act[o] = 3;
      st.ph[o] = 0;
    }
  }
}

function setKnobs(st, kv) {
  st.lq = clampi(Math.floor(kv[0] * 1024 + 0.5), -1024, 1024);
  st.th = clampi(Math.floor(kv[1] * 256 + 0.5), 0, 1024);
  const gv = clampi(Math.floor(kv[2] * 256 + 0.5), -256, 256);
  st.gq = gv < 0 ? (410 * (256 + gv)) >> 8 : 410 + ((358 * gv) >> 8);
  st.uq = clampi(Math.floor((kv[3] + 1) * 512 + 0.5), 0, 1024);
  const ti = (st.lq * 199) >> 10;
  const sn = SIN[ti & 1023], cs = SIN[(ti + 256) & 1023];
  st.lampX = 512 + ((496 * sn) >> 14);
  st.lampY = 640 - ((544 * cs) >> 14);
  const al = st.lq < 0 ? -st.lq : st.lq;
  const R = 26 + ((8 * al) >> 10);
  st.sinv = ((65536 * 256) / (R * R)) | 0;
  st.kGR = (288 * st.gq) >> 8;
  st.kGS = (288 * st.gq) >> 8;
  st.kHT = (640 * st.th) >> 8;
  st.drink = (st.th * st.th * 3) >> 16;
  const u2 = (st.uq * st.uq) >> 10, u3 = (u2 * st.uq) >> 10;
  st.nTarget = 4 + ((14 * ((u2 + u3) >> 1) + 512) >> 10);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  if (!st.ready) {
    st.ready = true;
    initWorld(st);
    for (let i = 0; i < PRE_TICKS; i++) {
      st.pre = i < PRE_SPAN;
      if (st.pre) {
        let alive = 0;
        for (let p = 0; p < MAXP; p++) if (st.act[p]) alive++;
        if (alive < st.nTarget && rnd32() % PRE_SPAN < st.nTarget) sow(st);
      }
      tick(st);
    }
    st.pre = false;
  }
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= TICK_US && n < 6) {
    tick(st);
    st.acc -= TICK_US;
    n++;
  }
  if (st.acc > TICK_US) st.acc = TICK_US;
}

// ---- drawing -------------------------------------------------------------------

// a thick segment, a b in Q8 LED, rad Q8, al 0..256; the far end is rounded when cap is set
function seg(fb, ax, ay, bx, by, rad, cr, cg, cb, al, cap) {
  const ux = bx - ax, uy = by - ay;
  const au = ux < 0 ? -ux : ux, av = uy < 0 ? -uy : uy;
  let len = au > av ? au + ((av * 3) >> 3) : av + ((au * 3) >> 3);
  let nx = 0, ny = 4096;
  if (len > 0) {
    len = (len + (((ux * ux + uy * uy) / len) | 0)) >> 1;
    const inv = (16777216 / len) | 0;
    nx = (ux * inv) >> 12;
    ny = (uy * inv) >> 12;
  }
  const ext = rad + 128;
  const cx = bx + (cap ? (nx * ext) >> 12 : 0), cy = by + (cap ? (ny * ext) >> 12 : 0);
  const ex = (ny < 0 ? -ny : ny) * ext, ey = (nx < 0 ? -nx : nx) * ext;
  let x0 = ((ax < cx ? ax : cx) - (ex >> 12) - 3) >> 8, x1 = ((ax > cx ? ax : cx) + (ex >> 12) + 3) >> 8;
  let y0 = ((ay < cy ? ay : cy) - (ey >> 12) - 3) >> 8, y1 = ((ay > cy ? ay : cy) + (ey >> 12) + 3) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let py = y0; py <= y1; py++) {
    const wy = py * 256 + 128 - ay;
    for (let px = x0; px <= x1; px++) {
      const wx = px * 256 + 128 - ax;
      const along = (wx * nx + wy * ny) >> 12;
      if (along < 0) continue;
      let lat = (wx * ny - wy * nx) >> 12;
      if (lat < 0) lat = -lat;
      let d = lat;
      if (along > len) {
        if (!cap) continue;
        const e = along - len;
        d = e > lat ? e + ((lat * 3) >> 3) : lat + ((e * 3) >> 3);
      }
      let c = rad + 128 - d;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * al) >> 8;
      const o = (py * W + px) * 3;
      fb[o] += ((cr - fb[o]) * c) >> 8;
      fb[o + 1] += ((cg - fb[o + 1]) * c) >> 8;
      fb[o + 2] += ((cb - fb[o + 2]) * c) >> 8;
    }
  }
}

// a leaf: centre Q8, unit direction Q14, half length and half width Q8, two tones for its two sides
function leaf(fb, cx, cy, dx, dy, La, Wb, c1, c2, al) {
  if (La < 64) La = 64;
  const ext = (La > Wb ? La : Wb) + 128;
  const invL = ((256 << 16) / La) | 0;
  const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  let hx = ((adx * La + ady * (Wb + 128)) >> 14) + 3, hy = ((ady * La + adx * (Wb + 128)) >> 14) + 3;
  if (hx > ext) hx = ext;
  if (hy > ext) hy = ext;
  let x0 = (cx - hx) >> 8, x1 = (cx + hx) >> 8, y0 = (cy - hy) >> 8, y1 = (cy + hy) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let py = y0; py <= y1; py++) {
    const wy = py * 256 + 128 - cy;
    for (let px = x0; px <= x1; px++) {
      const wx = px * 256 + 128 - cx;
      let along = (wx * dx + wy * dy) >> 14;
      const lat = (wx * dy - wy * dx) >> 14;
      if (along < 0) along = -along;
      const u = (along * invL) >> 16;
      if (u > 256) continue;
      const hw = (Wb * (65536 - u * u)) >> 16;
      let c = hw + 128 - (lat < 0 ? -lat : lat);
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * al) >> 8;
      const o = (py * W + px) * 3, k = lat < 0 ? c1 : c2;
      fb[o] += ((k[0] - fb[o]) * c) >> 8;
      fb[o + 1] += ((k[1] - fb[o + 1]) * c) >> 8;
      fb[o + 2] += ((k[2] - fb[o + 2]) * c) >> 8;
    }
  }
}

const LLEN = [600, 760, 860, 700], LWID = [330, 430, 480, 400]; // a leaf's half length and half width, Q8
const mixc = (a, b, t) => [a[0] + (((b[0] - a[0]) * t) >> 8), a[1] + (((b[1] - a[1]) * t) >> 8), a[2] + (((b[2] - a[2]) * t) >> 8)];
const STRAW = [168, 132, 62], STRAWR = [120, 92, 52];

function scene(st) {
  const fb = st.fb, M = st.M;
  const lx = st.lampX, ly = st.lampY, sinv = st.sinv;
  for (let y = 0; y < H; y++) {
    // the two moisture rows this row lies between
    const gy = (2 * (y - SURF) - 1) * 64;
    const cy0 = gy >> 8, fy = gy & 255;
    const r0 = clampi(cy0, 0, GH - 1) * GW, r1 = clampi(cy0 + 1, 0, GH - 1) * GW;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const dxq = x * 16 + 8 - lx, dyq = y * 16 + 8 - ly;
      const d2 = dxq * dxq + dyq * dyq;
      const gi = (((d2 >> 8) * sinv) >> 16);
      if (y < SURFROW[x]) {
        let r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
        if (gi < 255) {
          r += GLOW[gi * 3];
          g += GLOW[gi * 3 + 1];
          b += GLOW[gi * 3 + 2];
        }
        if (d2 < 1024) {
          r = 255;
          g = 244;
          b = 214;
        } else if (d2 < 1936) {
          r = (r + 255) >> 1;
          g = (g + 244) >> 1;
          b = (b + 214) >> 1;
        }
        fb[o] = r > 255 ? 255 : r;
        fb[o + 1] = g > 255 ? 255 : g;
        fb[o + 2] = b > 255 ? 255 : b;
      } else {
        const lv = SOIL[y * W + x] * 3;
        let r = SOILC[lv], g = SOILC[lv + 1], b = SOILC[lv + 2];
        // moisture, bilinear between the 2 LED cells
        const gx = (2 * x - 1) * 64;
        const cx0 = gx >> 8, fx = gx & 255;
        const c0 = clampi(cx0, 0, GW - 1), c1 = clampi(cx0 + 1, 0, GW - 1);
        const a = M[r0 + c0], bq = M[r0 + c1], c = M[r1 + c0], d = M[r1 + c1];
        if ((a | bq | c | d) >= 128) {
          const top = a + (((bq - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
          const m = (top + (((bot - top) * fy) >> 8)) >> 4;
          const wa = WA[m];
          r += ((WCOL[m * 3] - r) * wa) >> 8;
          g += ((WCOL[m * 3 + 1] - g) * wa) >> 8;
          b += ((WCOL[m * 3 + 2] - b) * wa) >> 8;
        }
        const dep = y - SURFROW[x];
        if (dep < 4 && gi < 255) {
          const k = (4 - dep) * 44;
          r += (GLOW[gi * 3] * k) >> 10;
          g += (GLOW[gi * 3 + 1] * k) >> 10;
          b += (GLOW[gi * 3 + 2] * k) >> 10;
        }
        fb[o] = r > 255 ? 255 : r;
        fb[o + 1] = g > 255 ? 255 : g;
        fb[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // stones, lit from the upper left
  for (let i = 0; i < NST; i++) {
    const cx = st.scx[i], cy = st.scy[i], R = st.srad[i];
    const ext = R + 128;
    const x0 = Math.max(0, (cx - ext) >> 8), x1 = Math.min(W - 1, (cx + ext) >> 8);
    const y0 = Math.max(0, (cy - ext) >> 8), y1 = Math.min(H - 1, (cy + ext) >> 8);
    for (let py = y0; py <= y1; py++)
      for (let px = x0; px <= x1; px++) {
        const dx = px * 256 + 128 - cx, dy = py * 256 + 128 - cy;
        const d2 = dx * dx + dy * dy;
        let c = ((((R * R - d2) >> 8) * 256) / R | 0) >> 1;
        c += 128;
        if (c <= 0) continue;
        if (c > 256) c = 256;
        const sh = 150 - (((dx + dy) * 90) / (R * 2) | 0);
        const o = (py * W + px) * 3;
        const sr = Math.min(255, (118 * sh) >> 8), sg = Math.min(255, (116 * sh) >> 8), sb = Math.min(255, (124 * sh) >> 8);
        fb[o] += ((sr - fb[o]) * c) >> 8;
        fb[o + 1] += ((sg - fb[o + 1]) * c) >> 8;
        fb[o + 2] += ((sb - fb[o + 2]) * c) >> 8;
      }
  }
}

function drawPlants(st) {
  const fb = st.fb;
  const ROOTC = [236, 222, 188], TIPC = [255, 140, 168];
  // roots
  for (let p = 0; p < MAXP; p++) {
    const act = st.act[p];
    if (!act) continue;
    const wq = act === 3 ? Math.min(256, ((st.ph[p] * 256) / st.tw[p]) | 0) : 0;
    const al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    for (let b = 0; b < 4; b++) {
      const bi = p * 4 + b;
      if (!st.bact[bi]) continue;
      const n = st.bn[bi], off = p * NR + BOFF[b];
      const tipx = st.btx[bi] >> 2, tipy = st.bty[bi] >> 2;
      for (let i = 0; i < n; i++) {
        const dtip = n - 1 - i;
        if (dtip >= 6) {
          // two settled nodes of one colour and width go in one stroke
          let col = ROOTC;
          if (sm > 0) col = mixc(col, STRAWR, sm);
          seg(fb, st.rnx[off + i], st.rny[off + i], st.rnx[off + i + 2], st.rny[off + i + 2], b === 0 ? 176 : 150, col[0], col[1], col[2], al, false);
          i++;
          continue;
        }
        const last = i === n - 1;
        const ax = st.rnx[off + i], ay = st.rny[off + i];
        const bx = last ? tipx : st.rnx[off + i + 1], by = last ? tipy : st.rny[off + i + 1];
        const rad = Math.min(b === 0 ? 176 : 150, 110 + dtip * 14);
        let col;
        if (dtip < 3) col = mixc(ROOTC, TIPC, st.bact[bi] === 1 ? (3 - dtip) * 85 : (3 - dtip) * 30);
        else col = ROOTC;
        if (sm > 0) col = mixc(col, STRAWR, sm);
        seg(fb, ax, ay, bx, by, rad, col[0], col[1], col[2], al, last);
      }
    }
  }
  // the seed coat, then the shoots
  for (let p = 0; p < MAXP; p++) {
    const act = st.act[p];
    if (!act) continue;
    const wq = act === 3 ? Math.min(256, ((st.ph[p] * 256) / st.tw[p]) | 0) : 0;
    const al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    const sn = st.sn[p], o = p * (SN + 2), stg = st.stgt[p];
    if (st.age[p] < 320) {
      const a2 = ((320 - st.age[p]) * 256 / 320) | 0;
      seg(fb, st.bx[p], st.by[p] + 90, st.bx[p], st.by[p] + 90, 330, 206, 150, 64, a2, true);
    }
    for (let i = 0; i < sn || (i === sn && st.sgrow[p] && st.sfrac[p] > 0); i++) {
      const ax = st.sxq[o + i], ay = st.syq[o + i];
      const bx = i < sn ? st.sxq[o + i + 1] : st.stx[p] >> 2, by = i < sn ? st.syq[o + i + 1] : st.sty[p] >> 2;
      const u = clampi(((i + 1) * 255 / stg) | 0, 0, 255);
      let col = [SHC[u * 3], SHC[u * 3 + 1], SHC[u * 3 + 2]];
      const tip = i >= sn - 1;
      if (tip && act === 1) col = mixc(col, [226, 246, 120], 190);
      if (sm > 0) col = mixc(col, STRAW, sm);
      const rad = 190 - ((i * 30 / stg) | 0);
      seg(fb, ax, ay, bx, by, rad, col[0], col[1], col[2], al, i === sn || (i === sn - 1 && !st.sgrow[p]));
    }
  }
  // leaves on top
  for (let p = 0; p < MAXP; p++) {
    const act = st.act[p];
    if (!act) continue;
    const wq = act === 3 ? Math.min(256, ((st.ph[p] * 256) / st.tw[p]) | 0) : 0;
    const al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    const o = p * (SN + 2);
    for (let j = 0; j < st.lcnt[p]; j++) {
      const node = st.lnode[p * 4 + j];
      const age = st.tick - st.lborn[p * 4 + j];
      const f = clampi(((age * 256) / 320) | 0, 24, 256);
      const shr = (f * (256 - (wq >> 2))) >> 8;
      const La = (LLEN[j] * shr) >> 8, Wb = (LWID[j] * shr) >> 8;
      const ai = st.sai[p * (SN + 1) + node - 1];
      const open = 64 + ((f * (j === 0 ? 100 : 90)) >> 8) + ((wq * 140) >> 8);
      const lit = st.plx[p], lity = st.ply[p];
      // fresh lime to deep green with age
      const ya = clampi(((age * 256) / 640) | 0, 0, 256);
      const fresh = j === 0 ? [150, 214, 78] : [168, 226, 88], deep = j === 0 ? [92, 176, 66] : [40, 138, 56];
      for (let s = -1; s <= 1; s += 2) {
        const li = (ai + s * open) & 1023;
        const dx = SIN[li], dy = SIN[(li + 256) & 1023];
        const bx = st.sxq[o + node], by = st.syq[o + node];
        const cx = bx + ((dx * La) >> 14), cy = by + ((dy * La) >> 14);
        const shine = clampi(210 + (((dx * lit + dy * lity) >> 14) >> 6), 92, 300);
        let c = mixc(fresh, deep, ya);
        c = [Math.min(255, (c[0] * shine) >> 8), Math.min(255, (c[1] * shine) >> 8), Math.min(255, (c[2] * shine) >> 8)];
        if (sm > 0) c = mixc(c, STRAW, sm);
        const c1 = [Math.min(255, (c[0] * 300) >> 8), Math.min(255, (c[1] * 300) >> 8), Math.min(255, (c[2] * 300) >> 8)];
        const c2 = [(c[0] * 214) >> 8, (c[1] * 214) >> 8, (c[2] * 214) >> 8];
        leaf(fb, cx, cy, dx, dy, La, Wb, c1, c2, al);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  scene(st);
  drawPlants(st);
  const fb = st.fb;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
    }
}
