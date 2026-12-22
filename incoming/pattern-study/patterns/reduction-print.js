// ===== Patternflow pattern =====
// Title:   Reduction Print
// Family:  reduction
// Idea:    One linoleum block prints a whole picture in colours by being cut away a little more before each one, so every time the sheet is rubbed and pulled off the block a darker ink lands only where the block still stands, and the print grows nested islands that keep the block's whole history, until a new block starts another print.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 569; the reduction linocut, printed from one block cut back between colours from the lightest ink to the darkest, and the baren rubbing and corner pull of hand printing
// Round:   569
// ===============================
// @matrix 64x128
// @knobs Motif=-1..1, Inks=0..4, Gouge=-1..1, Register=-1..1
//
// Knob 1: Motif. What the block is cut from. At -1 rolling hills, so the colours stand as terraced islands; at the opening rings spreading from three points, so the islands are nested rings that meet in lenses; at 1 a flowing grain, so the colours run in long bent bands like wood.
// Knob 2: Inks. How many colours the block prints after its light ground: three, four, five, six or seven. The first cuts clear wide areas and the last colours keep a few islands each.
// Knob 3: Gouge. The tool that clears the block. At -1 a fine V tool that cuts clean edges but leaves thin ridges of lino standing beside them, which print as echoes of every edge; at the opening a middle gouge that leaves one echo here and there; at 1 a broad U gouge whose scoops leave ragged edges and flecks of uncut lino that catch the ink beside every edge.
// Knob 4: Register. How true each colour lands on the last. At -1 every pull falls exactly where the last did; at the opening a colour wanders about one LED; at 1 the sheet is laid loosely, each colour lands up to four LEDs off and a little turned, and slivers of the colours under it show along its edges.
//
// The picture. The panel is the sheet on the press bed, a margin of bare paper round the block. The block was cut from one plan, a field over the sheet, and before each colour every place below the next level of that field was cleared away, so the first ink covers about two thirds of the block and the last only its highest islands. The first colour is rolled out as a blend of two inks, a light one from the print's own set and a darker one borrowed from another set, across the block at an angle new for every print. The inks go from light to dark and are nearly opaque, so each island shows its own colour with a breath of the one under it. A lamp hangs over the bed and drifts; the paper is pressed into the block where it took ink, so the edges of the islands stand in faint relief under it, and a colour just pulled is still wet and shines where the lamp is over it.
//
// The motion. For every colour the sheet is laid on the freshly inked block and rubbed with a baren, row by row, in small fast circles, and the ink shows faintly through the paper where it has been rubbed. Then the sheet is peeled back from one corner and the new colour comes up behind the fold. Between colours the sheet rests while the block is cut again. When the last colour is down the print rests a while and is lifted away, and the next sheet comes up from under it already carrying its ground and its first two colours, with a new plan and a new run of inks. The shop works through all seven sets of inks before it takes one up again. Now and then a sheet slips on the pins and one colour lands well off its mark.
//
// The device twin, reduction-print.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw. The print as it lies is kept per LED and built again only when a colour lands, a knob moves or the lamp crosses a step, so most frames read one colour per LED and add the light.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const BX0 = 3, BX1 = 61, BY0 = 4, BY1 = 124; // the block on the sheet, [BX0, BX1) x [BY0, BY1)
const BW = BX1 - BX0, BH = BY1 - BY0;
const CXB = 32, CYB = 64;
const NLMAX = 7; // most colours after the ground
const RUB = 84, PULL = 48, REST = 48, HOLD = 210, LIFT = 54; // ticks
const RH = 12, NRW = 10; // the baren's rows
const GH = 108; // how much of a rubbed colour shows through the paper, /256
const ALPHA = 218; // how opaque an ink is, /256
const ALPHA0 = 190; // the ground
// a paper, a ground, then seven inks from light to dark
const PAL = [
  [[238, 232, 218], [220, 236, 238], [176, 222, 230], [112, 196, 222], [60, 150, 210], [36, 104, 188], [28, 70, 156], [34, 40, 116], [18, 18, 56]],
  [[240, 234, 220], [250, 232, 178], [252, 212, 110], [250, 170, 84], [238, 112, 78], [214, 56, 70], [160, 28, 78], [96, 18, 74], [36, 10, 44]],
  [[232, 234, 220], [226, 240, 196], [196, 228, 134], [146, 206, 104], [78, 168, 108], [38, 128, 110], [20, 88, 90], [16, 56, 70], [10, 28, 36]],
  [[238, 232, 236], [236, 220, 242], [218, 186, 242], [188, 146, 236], [158, 98, 220], [128, 58, 188], [96, 30, 148], [58, 20, 108], [28, 10, 56]],
  [[240, 234, 226], [250, 224, 218], [250, 186, 186], [240, 136, 156], [208, 76, 128], [60, 150, 160], [28, 108, 128], [20, 68, 98], [14, 28, 48]],
  [[226, 228, 236], [208, 218, 240], [168, 188, 236], [118, 138, 222], [250, 198, 88], [60, 78, 170], [40, 48, 130], [24, 28, 88], [12, 12, 38]],
  [[236, 230, 214], [244, 228, 196], [234, 202, 140], [214, 162, 92], [188, 114, 58], [150, 76, 42], [106, 54, 34], [66, 38, 30], [26, 18, 16]],
];
const NPAL = PAL.length;

const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// sine over 1024 steps of a turn in Q14, Bhaskara's rational form
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
// smoothstep over a cell, Q8
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// bits set in a byte: how many colours a place took
const PC = new Int32Array(256);
for (let i = 0; i < 256; i++) { let c = 0; for (let b = i; b; b >>= 1) c += b & 1; PC[i] = c; }
// the lamp's pool on the bed by squared distance / 64, Q8, and the wet shine by squared distance / 16
const VG = new Int32Array(1024);
const SP = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  VG[i] = 256 - idiv(i * 46, i + 220);
  SP[i] = idiv(90 * 1600, 1600 + i * i);
}
// how a ring fades with distance from its stone, Q12, by LED; and the three stones' weights
const RA = new Int32Array(160);
for (let i = 0; i < 160; i++) RA[i] = idiv(4096 * 40, 40 + i);
const RW = [256, 176, 120];
// the fold of a sheet being peeled, across its width, Q8
const CS = new Int32Array(17);
for (let i = 0; i <= 16; i++) CS[i] = 300 - ((i - 5) * (i - 5) * 3);

function hash(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return (h ^ (h >>> 16)) >>> 0;
}
// value noise, cells of 1 << sh LEDs, 0..4095
function vnoise(x, y, sh, s) {
  const cx = x >> sh, cy = y >> sh;
  const fx = SM[(x - (cx << sh)) << (8 - sh)], fy = SM[(y - (cy << sh)) << (8 - sh)];
  const a = hash(cx, cy, s) & 4095, b = hash(cx + 1, cy, s) & 4095;
  const c = hash(cx, cy + 1, s) & 4095, d = hash(cx + 1, cy + 1, s) & 4095;
  const ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}
// the same, wrapping on the panel so it tiles, 0..4095
function tnoise(x, y, sh, s) {
  const cx = x >> sh, cy = y >> sh, mx = (W >> sh) - 1, my = (H >> sh) - 1;
  const fx = SM[(x - (cx << sh)) << (8 - sh)], fy = SM[(y - (cy << sh)) << (8 - sh)];
  const x0 = cx & mx, x1 = (cx + 1) & mx, y0 = cy & my, y1 = (cy + 1) & my;
  const a = hash(x0, y0, s) & 4095, b = hash(x1, y0, s) & 4095;
  const c = hash(x0, y1, s) & 4095, d = hash(x1, y1, s) & 4095;
  const ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}

// which of the seven inks prints colour k of n
const inkOf = (k, n) => idiv(k * 7 + (n >> 1), n);

function newState() {
  return {
    init: 0, acc: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, n: 5,
    F: new Int16Array(NPX), NT: new Uint8Array(NPX), MASK: new Uint8Array(NPX), OLD: new Uint8Array(NPX),
    BR: new Uint8Array(NPX), BG: new Uint8Array(NPX), BB: new Uint8Array(NPX), GB: new Uint8Array(NPX), ck: -1,
    TR: new Int32Array(256), TG: new Int32Array(256), TB: new Int32Array(256),
    TR2: new Int32Array(256), TG2: new Int32Array(256), TB2: new Int32Array(256),
    OR2: new Int32Array(256), OG2: new Int32Array(256), OB2: new Int32Array(256),
    used: 0, bpal: 0, bdx: 0, bdy: 0, bsc: 0, obdx: 0, obdy: 0, obsc: 0,
    OR: new Int32Array(256), OG: new Int32Array(256), OB: new Int32Array(256),
    HIST: new Int32Array(1024), thr: new Int32Array(NLMAX + 1),
    rcx: new Int32Array(3), rcy: new Int32Array(3), rph: new Int32Array(3),
    odx: new Int32Array(NLMAX + 1), ody: new Int32Array(NLMAX + 1), orot: new Int32Array(NLMAX + 1),
    gsx: new Int32Array(NLMAX + 1), gsy: new Int32Array(NLMAX + 1),
    DX2: new Int32Array(W), DY2: new Int32Array(H), ROWJ: new Int32Array(H),
    pal: 0, hs1: 0, hs2: 0, ns: 0, rk: 0, gc: 0, gsn: 0, gk: 0, gw: 0,
    slipK: 0, slipX: 0, slipY: 0,
    L: 0, phase: 0, t: 0, len: 0, corner: 0, wet: 0, lp1: 0, lp2: 0, bph: 0,
  };
}

// the plan the block is cut from, 0..1023 at every LED
function computeF(s) {
  const m = s.k1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const hl = vnoise(x, y, 4, s.hs1) * 2 + vnoise(x, y, 3, s.hs2) - 6142;
      let f = hl >> 2;
      if (m < 256) {
        // rings round three stones, strongest at the first, fading as they spread
        let rp = 0;
        for (let j = 0; j < 3; j++) {
          const dx = x - s.rcx[j], dy = y - s.rcy[j];
          const d = isqrt((dx * dx + dy * dy) << 8); // Q4
          const a = RA[d >> 4];
          rp += ((((sinq(((d * s.rk) >> 8) + s.rph[j]) + 16384) >> 3) * a) >> 12) * RW[j];
        }
        rp = ((rp >> 8) * 3 >> 1) - 5000;
        if (m <= 0) f += (hl * -m + rp * (256 + m)) >> 8;
        else f += (rp * (256 - m)) >> 8;
      }
      if (m > 0) {
        // a grain bent by a slow swell and by the hills
        const wv = vnoise(x, y, 5, s.hs2 ^ 0x5bd1) - 2048;
        const v = ((x * s.gc + y * s.gsn) >> 4) + ((wv * s.gw) >> 14) + (hl >> 5); // Q4
        const gr = sinq((v * s.gk) >> 8) >> 1;
        f += (gr * m) >> 8;
      }
      let fi = ((f + 9216) * 57) >> 10;
      fi = fi < 0 ? 0 : fi > 1023 ? 1023 : fi;
      s.F[y * W + x] = fi;
    }
  }
}

// the level each colour is cut back to: colour k keeps the top (n + 1 - k) / (n + 1) of the block
// how much of the block is still standing under colour k of n, out of 1024: the
// first cuts take wide areas and the last colours keep a few islands, (k/(n+1))^0.6
const QS = [
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 676, 0, 0, 0, 0, 0, 0,
  0, 530, 803, 0, 0, 0, 0, 0,
  0, 446, 676, 862, 0, 0, 0, 0,
  0, 390, 591, 754, 896, 0, 0, 0,
  0, 349, 530, 676, 803, 918, 0, 0,
  0, 319, 483, 616, 732, 837, 934, 0,
  0, 294, 446, 568, 676, 772, 862, 945,
];

function computeThr(s) {
  const Hh = s.HIST;
  Hh.fill(0);
  for (let y = BY0; y < BY1; y++) for (let x = BX0; x < BX1; x++) Hh[s.F[y * W + x]]++;
  const total = BW * BH;
  let k = 1, cum = 0;
  for (let v = 0; v < 1024 && k <= s.n; v++) {
    cum += Hh[v];
    while (k <= s.n && cum * 1024 >= total * QS[s.n * 8 + k]) { s.thr[k] = v; k++; }
  }
  while (k <= s.n) { s.thr[k] = 1023; k++; }
}

// which colours every LED took: bit 0 the ground, bit k colour k
function computeMask(s) {
  const g = s.k3 + 256, c = 512 - g;
  const amp = 8 + ((g * 120) >> 9);
  const sc = 448 - ((g * 320) >> 9);
  const cw = 30 + ((g * 150) >> 9);
  const fleck = 300 - ((g * 100) >> 9);
  // a fine tool leaves ridges of uncut lino echoing each edge, the first nearly whole
  const e1 = c >> 1, e2 = (c - 128) >> 1, e3 = (c - 256) >> 1;
  const reg = s.k4 + 256;
  const ra = (((reg * reg) >> 9) * reg * 3) >> 13; // Q4
  const OX = [0, 0, 0, 0, 0, 0, 0, 0], OY = [0, 0, 0, 0, 0, 0, 0, 0], RT = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k <= s.n; k++) {
    OX[k] = (s.odx[k] * ra) >> 8;
    OY[k] = (s.ody[k] * ra) >> 8;
    RT[k] = (s.orot[k] * ra * 6) >> 8;
    if (k > 0 && k === s.slipK) { OX[k] += s.slipX; OY[k] += s.slipY; }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 0;
      for (let k = 0; k <= s.n; k++) {
        const X4 = (x << 4) - OX[k] + (((y - CYB) * RT[k]) >> 10);
        const Y4 = (y << 4) - OY[k] - (((x - CXB) * RT[k]) >> 10);
        const bx = (X4 + 8) >> 4, by = (Y4 + 8) >> 4;
        if (bx < BX0 || bx >= BX1 || by < BY0 || by >= BY1) continue;
        if (k === 0) { m |= 1; continue; }
        const fv = s.F[by * W + bx];
        const nx = (((bx * sc) >> 8) + s.gsx[k]) & 63, ny = (((by * sc) >> 8) + s.gsy[k]) & 127;
        const fe = fv + (((s.NT[ny * W + nx] - 128) * amp) >> 7);
        const t = s.thr[k];
        if (fe > t) m |= 1 << k;
        else {
          const d = t - fe;
          if (d < cw && s.NT[((ny + 64) & 127) * W + ((nx + 32) & 63)] > fleck) m |= 1 << k;
          else if (d >= 68 && d < 290) {
            const j = idiv(d - 68, 74), o = d - 68 - j * 74;
            if (o < 40) {
              const n3 = s.NT[((ny + 32) & 127) * W + ((nx + 16) & 63)];
              if (n3 < (j === 0 ? e1 : j === 1 ? e2 : e3)) m |= 1 << k;
            }
          }
        }
      }
      s.MASK[y * W + x] = m;
    }
  }
  s.ck = -1;
}

// every stack of colours over the paper, twice: once for each end of the blend roll, a
// light ink of this palette and a darker one borrowed from another
function buildT(s) {
  const P = PAL[s.pal];
  for (let v = 0; v < 2; v++) {
    const c1 = PAL[v ? s.bpal : s.pal][1 + inkOf(1, s.n) + (v ? 2 : 0)];
    const TR = v ? s.TR2 : s.TR, TG = v ? s.TG2 : s.TG, TB = v ? s.TB2 : s.TB;
    for (let m = 0; m < 256; m++) {
      let r = P[0][0], g = P[0][1], b = P[0][2];
      for (let k = 0; k <= s.n; k++) {
        if (!(m & (1 << k))) continue;
        const c = k === 0 ? P[1] : k === 1 ? c1 : P[1 + inkOf(k, s.n)];
        const a = k === 0 ? ALPHA0 : ALPHA;
        r += ((c[0] - r) * a) >> 8;
        g += ((c[1] - g) * a) >> 8;
        b += ((c[2] - b) * a) >> 8;
      }
      TR[m] = r; TG[m] = g; TB[m] = b;
    }
  }
  s.ck = -1;
}

// the noise the gouge leaves along an edge, and the paper's grain
function buildNT(s) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = tnoise(x, y, 3, s.ns) * 3 + tnoise(x, y, 2, s.ns + 7);
      s.NT[y * W + x] = v >> 6;
    }
  }
}

function newEdition(s) {
  // the shop works through all its sets of inks before it takes one up again
  s.used |= 1 << s.pal;
  if (s.used === (1 << NPAL) - 1) s.used = 1 << s.pal;
  let pick = rndi(NPAL - PC[s.used]);
  for (let q = 0; q < NPAL; q++) {
    if (s.used & (1 << q)) continue;
    if (pick === 0) { s.pal = q; break; }
    pick--;
  }
  s.hs1 = rnd32() | 0;
  s.hs2 = rnd32() | 0;
  s.ns = rnd32() & 65535;
  for (let j = 0; j < 3; j++) {
    s.rcx[j] = BX0 + 6 + rndi(BW - 12);
    s.rcy[j] = BY0 + 8 + rndi(BH - 16);
    s.rph[j] = rndi(1024);
  }
  s.rk = idiv(16384, 11 + rndi(7));
  const ga = rndi(1024);
  s.gc = cosq(ga) >> 6;
  s.gsn = sinq(ga) >> 6;
  s.gk = idiv(16384, 14 + rndi(9));
  s.gw = 1500 + rndi(1500);
  for (let k = 0; k <= NLMAX; k++) {
    s.odx[k] = rndi(513) - 256;
    s.ody[k] = rndi(513) - 256;
    s.orot[k] = rndi(513) - 256;
    s.gsx[k] = rndi(64);
    s.gsy[k] = rndi(128);
  }
  // now and then a sheet slips on the pins for one colour
  const slip = rndi(5);
  s.slipK = slip === 0 ? 2 + rndi(6) : 0;
  const sx = rndi(2) ? 1 : -1;
  s.slipX = sx * (80 + rndi(48));
  const sy = rndi(2) ? 1 : -1;
  s.slipY = sy * (32 + rndi(48));
  // the first colour is rolled out as a blend of two inks, across the block at a new angle
  s.bpal = (s.pal + 1 + rndi(NPAL - 1)) % NPAL;
  const ba = rndi(1024);
  s.bdx = cosq(ba) >> 6;
  s.bdy = sinq(ba) >> 6;
  const hl = ((Math.abs(s.bdx) * (BW >> 1) + Math.abs(s.bdy) * (BH >> 1)) >> 8) + 1;
  s.bsc = idiv(160 << 8, hl);
  buildNT(s);
  computeF(s);
  computeThr(s);
  computeMask(s);
  buildT(s);
}

const PH_REST = 0, PH_RUB = 1, PH_PULL = 2, PH_HOLD = 3, PH_LIFT = 4;

function tick(s) {
  s.t++;
  s.lp1 = (s.lp1 + 23) & 65535;
  s.lp2 = (s.lp2 + 37) & 65535;
  s.bph = (s.bph + 92) & 1023;
  if (s.wet > 0) s.wet--;
  if (s.phase === PH_REST) {
    if (s.t >= s.len) {
      s.t = 0;
      s.phase = s.L < s.n ? PH_RUB : PH_HOLD;
    }
  } else if (s.phase === PH_RUB) {
    if (s.t >= RUB) { s.t = 0; s.phase = PH_PULL; s.corner = rndi(4); }
  } else if (s.phase === PH_PULL) {
    if (s.t >= PULL) {
      s.t = 0;
      s.L++;
      s.wet = 300;
      s.phase = PH_REST;
      s.len = REST + rndi(60);
    }
  } else if (s.phase === PH_HOLD) {
    if (s.L < s.n) { s.t = 0; s.phase = PH_REST; s.len = 20; }
    else if (s.t >= HOLD) {
      // the finished print is lifted off the next sheet
      const vis = (2 << s.L) - 1;
      for (let i = 0; i < NPX; i++) s.OLD[i] = s.MASK[i] & vis;
      s.OR.set(s.TR); s.OG.set(s.TG); s.OB.set(s.TB);
      s.OR2.set(s.TR2); s.OG2.set(s.TG2); s.OB2.set(s.TB2);
      s.obdx = s.bdx; s.obdy = s.bdy; s.obsc = s.bsc;
      newEdition(s);
      // the next sheet off the pile already holds the ground and two colours
      s.L = 2;
      s.wet = 0;
      s.t = 0;
      s.phase = PH_LIFT;
      s.corner = rndi(4);
    }
  } else if (s.phase === PH_LIFT) {
    if (s.t >= LIFT) { s.t = 0; s.phase = PH_REST; s.len = REST + rndi(60); }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  const k1 = cl(kv[0], -256, 256), k2 = cl(kv[1], 0, 1024), k3 = cl(kv[2], -256, 256), k4 = cl(kv[3], -256, 256);
  let n = 3 + (k2 >> 8);
  if (n > NLMAX) n = NLMAX;
  if (!s.init) {
    s.init = 1;
    s.k1 = k1; s.k2 = k2; s.k3 = k3; s.k4 = k4; s.n = n;
    for (let y = 0; y < H; y++) s.ROWJ[y] = y >= BY0 && y < BY1 ? idiv(y - BY0, RH) : -1;
    s.pal = rndi(NPAL);
    s.used = 0;
    s.lp1 = rnd32() & 65535;
    s.lp2 = rnd32() & 65535;
    newEdition(s);
    // the opening: all but the last colour down, the last but one still wet
    s.L = n - 1;
    s.wet = 140;
    s.phase = PH_REST;
    s.t = 0;
    s.len = 30;
  } else {
    const f = k1 !== s.k1, t = n !== s.n, mk = k3 !== s.k3 || k4 !== s.k4;
    s.k1 = k1; s.k2 = k2; s.k3 = k3; s.k4 = k4;
    if (t) {
      // the same share of the print stays done
      s.L = idiv(s.L * n + (s.n >> 1), s.n);
      if (s.L > n) s.L = n;
      s.n = n;
    }
    if (f) computeF(s);
    if (f || t) computeThr(s);
    if (f || t || mk) computeMask(s);
    if (t) buildT(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// the print as it lies: its colours, the blend roll, the relief at the edges of the islands
// and the paper's grain, kept until a colour lands, a knob moves or the lamp shifts
function buildBase(s, vis, ex, ey) {
  for (let y = 0; y < H; y++) {
    const row = y * W;
    const yu = y > 0 ? row - W : row, yd = y < H - 1 ? row + W : row;
    const uy = (y - 64) * s.bdy;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const m = s.MASK[i], mv = m & vis;
      let r = s.TR[mv], g = s.TG[mv], b = s.TB[mv];
      let gb = 0;
      if (m & 2) {
        gb = 128 + ((((x - 32) * s.bdx + uy) * s.bsc) >> 16);
        gb = gb < 0 ? 0 : gb > 255 ? 255 : gb;
        r += ((s.TR2[mv] - r) * gb) >> 8;
        g += ((s.TG2[mv] - g) * gb) >> 8;
        b += ((s.TB2[mv] - b) * gb) >> 8;
      }
      s.GB[i] = gb;
      // the paper is pressed in where it took ink
      const ml = x > 0 ? s.MASK[i - 1] : m, mr = x < W - 1 ? s.MASK[i + 1] : m;
      const gx = PC[mr & vis] - PC[ml & vis], gy = PC[s.MASK[yd + x] & vis] - PC[s.MASK[yu + x] & vis];
      const t = (gx * ex + gy * ey) * 3 + ((s.NT[i] - 128) >> 5);
      r += t; g += t; b += t;
      s.BR[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      s.BG[i] = g < 0 ? 0 : g > 255 ? 255 : g;
      s.BB[i] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  // the lamp drifts over the bed
  const lx = 32 + ((sinq(s.lp1 >> 6) * 44) >> 14), ly = 64 + ((sinq(s.lp2 >> 6) * 84) >> 14);
  for (let x = 0; x < W; x++) { const d = x - lx; s.DX2[x] = d * d; }
  for (let y = 0; y < H; y++) { const d = y - ly; s.DY2[y] = d * d; }
  const ex = -2 + ((lx - 32) >> 4), ey = -2 + ((ly - 64) >> 4);
  const L = s.L, vis = (2 << L) - 1, kb = 2 << L, top = 1 << L;
  const key = vis | ((ex + 16) << 9) | ((ey + 16) << 14);
  if (key !== s.ck) { buildBase(s, vis, ex, ey); s.ck = key; }
  const wet = s.wet > 256 ? 256 : s.wet;
  const ph = s.phase;
  // the baren: where it is along its rows, and how far round its small circle
  let bj = -1, bxq = 0, byq = 0, bdir = 1;
  if (ph === PH_RUB) {
    const pos = idiv(s.t * NRW * BW * 16, RUB);
    bj = idiv(pos, BW * 16);
    const al = pos - bj * BW * 16;
    bdir = bj & 1 ? -1 : 1;
    bxq = BX0 * 16 + (bdir > 0 ? al : BW * 16 - al);
    byq = BY0 * 16 + bj * RH * 16 + RH * 8;
    bxq += (cosq(s.bph) * 48) >> 14;
    byq += (sinq(s.bph) * 32) >> 14;
  }
  // the fold: a line across the sheet from the corner it is peeled at
  let ax = 1, ay = 1, p16 = 0;
  if (ph === PH_PULL || ph === PH_LIFT) {
    ax = s.corner & 1 ? -1 : 1;
    ay = s.corner & 2 ? -1 : 1;
    const len = ph === PH_PULL ? PULL : LIFT;
    const u = idiv(s.t * 256, len); // 0..255
    const e = (u * u * (768 - 2 * u)) >> 16; // eased
    const smin = (ax > 0 ? 0 : -(W - 1)) + (ay > 0 ? 0 : -(H - 1));
    p16 = (smin - 14) * 16 + idiv(e * (W + H + 26) * 16, 256);
  }
  const P = PAL[s.pal][0];
  for (let y = 0; y < H; y++) {
    const row = y * W, dy2 = s.DY2[y], jy = s.ROWJ[y];
    const ouy = (y - 64) * s.obdy;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const m = s.MASK[i];
      let r = s.BR[i], g = s.BG[i], b = s.BB[i];
      let shadow = 256, flat = 0;
      if (ph === PH_RUB) {
        let a = 0;
        if (jy >= 0) {
          if (jy < bj) a = GH;
          else if (jy === bj) {
            const d = ((x << 4) - bxq) * bdir;
            a = d <= -32 ? GH : d < 32 ? (GH * (32 - d)) >> 6 : 0;
          }
        }
        const dxq = (x << 4) + 8 - bxq, dyq = (y << 4) + 8 - byq;
        const dd = dxq * dxq + dyq * dyq;
        if (dd < 9216) a = 170;
        else if (dd < 13456) shadow = 226;
        if (a > 0 && (m & kb)) {
          // the next colour showing through the back of the sheet under the baren
          const mn = (m & vis) | kb, gb = s.GB[i];
          const nr = s.TR[mn] + (((s.TR2[mn] - s.TR[mn]) * gb) >> 8);
          const ng = s.TG[mn] + (((s.TG2[mn] - s.TG[mn]) * gb) >> 8);
          const nb = s.TB[mn] + (((s.TB2[mn] - s.TB[mn]) * gb) >> 8);
          r += ((nr - r) * a) >> 8;
          g += ((ng - g) * a) >> 8;
          b += ((nb - b) * a) >> 8;
        }
      } else if (ph === PH_PULL || ph === PH_LIFT) {
        const e = (ax * x + ay * y) * 16 - p16;
        if (ph === PH_PULL && (m & kb)) {
          // still lying on the block, the new colour faint through the paper, or pulled
          const mn = (m & vis) | kb, gb = s.GB[i];
          const nr = s.TR[mn] + (((s.TR2[mn] - s.TR[mn]) * gb) >> 8);
          const ng = s.TG[mn] + (((s.TG2[mn] - s.TG[mn]) * gb) >> 8);
          const nb = s.TB[mn] + (((s.TB2[mn] - s.TB[mn]) * gb) >> 8);
          if (e >= 0) {
            r += ((nr - r) * GH) >> 8;
            g += ((ng - g) * GH) >> 8;
            b += ((nb - b) * GH) >> 8;
          } else {
            const pt = (s.NT[i] - 128) >> 5;
            r = nr + pt; g = ng + pt; b = nb + pt;
          }
        }
        if (ph === PH_LIFT && e >= 0) {
          // the old print still over the new sheet
          const mo = s.OLD[i];
          r = s.OR[mo]; g = s.OG[mo]; b = s.OB[mo];
          if (mo & 2) {
            let go = 128 + ((((x - 32) * s.obdx + ouy) * s.obsc) >> 16);
            go = go < 0 ? 0 : go > 256 ? 256 : go;
            r += ((s.OR2[mo] - r) * go) >> 8;
            g += ((s.OG2[mo] - g) * go) >> 8;
            b += ((s.OB2[mo] - b) * go) >> 8;
          }
          const pt = (s.NT[i] - 128) >> 5;
          r += pt; g += pt; b += pt;
        } else if (e < 0 && e > -112) {
          // the lifted flap over the fold, its back catching the lamp
          const c = CS[(-e * 37) >> 8];
          r = (P[0] * c) >> 8; g = (P[1] * c) >> 8; b = (P[2] * c) >> 8;
          flat = 1;
        } else if (e <= -112 && e > -208) shadow = 170 + (((-112 - e) * 229) >> 8);
      }
      const dq = s.DX2[x] + dy2;
      const v = (VG[dq >> 6 > 1023 ? 1023 : dq >> 6] * shadow) >> 8;
      r = (r * v) >> 8; g = (g * v) >> 8; b = (b * v) >> 8;
      if (wet && (m & top) && !flat) {
        const sp = (SP[dq >> 4 > 1023 ? 1023 : dq >> 4] * wet) >> 8;
        r += sp; g += sp; b += (sp * 230) >> 8;
      }
      r = r < 0 ? 0 : r > 255 ? 255 : r;
      g = g < 0 ? 0 : g > 255 ? 255 : g;
      b = b < 0 ? 0 : b > 255 ? 255 : b;
      display.setPixel(x, y, r, g, b);
    }
  }
}
