// ===== Patternflow pattern =====
// Title:   Gel Shadows
// Family:  gelshadow
// Idea:    Three lamps, one red, one green and one blue, wander over a dark polished floor among columns of black stone and columns of coloured glass, and every column throws a soft shadow from every lamp, so where one lamp is hidden the floor turns to the colour of the other two, a glass column lets its own colour through, and a lamp that swings low throws its shadows the length of the panel.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: coloured shadows, the demonstration of additive colour that Goethe described in his Theory of Colours (1810, years from memory); the shadow of a finite column from a point lamp and the drawing original, pattern round 355
// Round:   357
// ===============================
// @matrix 64x128
// @knobs Columns=-1..1, Spread=0..4, Hang=-1..1, Gels=-1..1
//
// Knob 1: Columns. How many columns stand on the floor. At the bottom three, at the top twelve, each throwing
//   three shadows.
// Knob 2: Spread. How far apart the lamps wander. At zero they hang almost together and every shadow is one
//   black shadow with coloured fringes; turned up they part, and each column shows its three colours.
// Knob 3: Hang. How high the lamps hang. Low, the pools are small and bright and the shadows run the length of
//   the panel; high, the pools are wide and dim and the shadows are stubs.
// Knob 4: Gels. How many of the columns are coloured glass. At the bottom all are black stone and the shadows are
//   black; turned up, the glass columns let their own colour through and colour the floor behind them.

const W = 64;
const H = 128;
const NCOL = 12;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

// integer square root, the bitwise way, so the board needs no libm
function isqrt(n) {
  let r = 0;
  let b = 1 << 28;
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

// the light of one lamp on the floor by 32 times the squared distance in pool radii
const ET = new Uint16Array(256);
for (let j = 0; j < 256; j++) ET[j] = Math.floor(261120 / ((32 + j) * (32 + j)));
// how wide a shadow's soft edge is by its half width in 1/8 LED: 128 / that width, Q8
const RW = new Int32Array(96);
for (let i = 0; i < 96; i++) RW[i] = Math.floor(32768 / (i * 2 < 4 ? 4 : i * 2));
// the tone curve: light that piled up in a LED, Q8 and up to eight times, to the 8-bit step it is shown at
const TONE = new Uint8Array(2048);
{
  let e = 65536;
  for (let i = 0; i < 2048; i++) {
    TONE[i] = (255 * (65536 - e)) >> 16;
    e -= (e * 26) >> 12;
  }
}
// the bulb of a lamp by 1/32 of the squared distance, Q8
const BG = new Uint8Array(96);
for (let j = 0; j < 96; j++) {
  const o = 96 - j;
  BG[j] = (o * o * o * 255) >> 20;
}
// the floor: a polished dark stone, a little uneven, Q8
const FL = new Uint8Array(W * H);
{
  const CN = new Uint8Array(9 * 17);
  for (let j = 0; j < 17; j++) for (let i = 0; i < 9; i++) CN[j * 9 + i] = hsh(i, j + 100) & 31;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = x >> 3, j = y >> 3, fx = (x & 7) * 32, fy = (y & 7) * 32;
      const a = CN[j * 9 + i], b = CN[j * 9 + i + 1], c = CN[(j + 1) * 9 + i], d = CN[(j + 1) * 9 + i + 1];
      const top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
      const coarse = (top * 256 + (bot - top) * fy) >> 16; // 0..31
      FL[y * W + x] = 120 + (coarse >> 1) + (hsh(x, y) & 15);
    }
  }
}

// ---------------------------------------------------------------- the room
// columns: where each orbits (LEDs), how far it strays, its radius and its height (LEDs), the glass it is
const OCX = [44, 16, 36, 14, 48, 26, 30, 52, 10, 50, 22, 40];
const OCY = [58, 40, 92, 82, 22, 112, 20, 100, 14, 78, 62, 120];
const ORX = [6, 5, 7, 4, 5, 6, 4, 3, 3, 4, 5, 5];
const ORY = [9, 8, 10, 7, 6, 8, 6, 5, 4, 7, 8, 5];
const CR = [112, 88, 100, 76, 94, 82, 70, 112, 62, 88, 76, 100]; // radius, Q4
const CH = [304, 256, 288, 224, 272, 320, 208, 272, 224, 288, 256, 240]; // height, Q4
const CV = [14, 19, 11, 23, 17, 13, 21, 15, 25, 12, 18, 16]; // how fast it goes round, per microsecond
const CO = [300, 1900, 3100, 800, 2400, 3700, 1200, 2700, 600, 3400, 1500, 2200]; // where on its round it starts
const GRK = [3, 0, 7, 5, 10, 2, 8, 1, 11, 4, 9, 6]; // the glass goes to the columns in this order
const GCOL = [0, 3, 1, 4, 2, 5, 3, 1, 5, 0, 4, 2]; // which glass: red, green, blue, cyan, magenta, yellow
const IR = new Int32Array(NCOL); // 65536 over a column's radius, so a pixel divides by nothing
for (let k = 0; k < NCOL; k++) IR[k] = Math.trunc(65536 / CR[k]);
// what a glass lets each lamp through, red lamp, green lamp, blue lamp
const GT = [
  [230, 26, 22], [24, 228, 34], [26, 40, 236], [22, 226, 232], [232, 26, 226], [234, 226, 26],
];
// lamp gain, Q8: the green is the brightest LED and the blue the dimmest
const LG = [700, 540, 820];
const LXV = [97, 61, 131]; // each lamp's way round, per microsecond
const LYV = [73, 113, 53];
const LBV = [41, 57, 29];

// what is left of each lamp's light is kept for every second LED across and down, so a shadow is painted a quarter as often
const VS = 33; // cells in a row: 32 and one past the edge, so the last LED has two to lie between
const VR = 65; // and rows of them: 64 and one past the edge
const SEGL = 256; // a shadow is painted in pieces this long, Q4, so each piece has a box of its own
const AMAX = 720; // the longest a shadow runs, Q4; a lamp hung low would throw it across the panel
const W0 = 10; // the softest an edge is, Q4
const WK = 28; // how much softer a shadow gets per LED of length, Q8

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false, nc: 8, ng: 4, sq: 128, hq: 128,
    px: new Uint32Array([0x10000000, 0x6a000000, 0xb8000000]),
    py: new Uint32Array([0x35000000, 0x81000000, 0xd0000000]),
    pb: new Uint32Array([0x20000000, 0x77000000, 0xc1000000]),
    pcx: 0x2a000000, pcy: 0x91000000,
    pc: new Uint32Array(NCOL),
    sw: 30000000, sage: -1, swho: 0,
    kw: 60000000, kage: -1, kwho: 0,
    lx: new Int32Array(3), ly: new Int32Array(3), lh: new Int32Array(3), lg: new Int32Array(3),
    cx: new Int32Array(NCOL), cy: new Int32Array(NCOL),
    V: new Uint8Array(VS * VR * 3),
    MK: new Uint8Array(W * H), MC: new Uint16Array(W * H), MD: new Uint8Array(W * H),
    ux: new Int32Array(NCOL * 3), uy: new Int32Array(NCOL * 3),
  };
}

export function setup(params) {
  params.st = newState();
}

const SURGE = new Uint8Array(13); // how low a lamp is carried by the second of its swing: 0 high, 255 low
for (let i = 0; i < 13; i++) SURGE[i] = i < 4 ? Math.floor((i * 255) / 4) : i < 9 ? 255 : Math.floor(((12 - i) * 255) / 3);
const FLK = [0, 256, 0, 0, 256, 0, 256, 256, 0, 256, 256, 256, 256, 256, 256, 256];

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const cq = Math.floor((v0 + 1) * 128 + 0.5);
  st.nc = 3 + ((cq * 9 + 128) >> 8);
  st.sq = Math.floor(v1 * 64 + 0.5);
  st.hq = Math.floor((v2 + 1) * 128 + 0.5);
  st.ng = (Math.floor((v3 + 1) * 128 + 0.5) * 11) >> 8;

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  for (let i = 0; i < 3; i++) {
    st.px[i] = add(st.px[i], LXV[i]);
    st.py[i] = add(st.py[i], LYV[i]);
    st.pb[i] = add(st.pb[i], LBV[i]);
  }
  st.pcx = add(st.pcx, 23);
  st.pcy = add(st.pcy, 17);
  for (let k = 0; k < NCOL; k++) st.pc[k] = add(st.pc[k], CV[k]);

  // a lamp swings low now and then, and another winks
  if (st.sage >= 0) {
    st.sage += us;
    if (st.sage >= 12000000) st.sage = -1;
  }
  st.sw -= us;
  if (st.sw <= 0) {
    if (st.sage < 0) {
      st.sage = 0;
      st.swho = ((rnd32() >>> 8) % 3);
    }
    st.sw = 45000000 + Math.floor(((rnd32() >>> 8) * 50000000) / 16777216);
  }
  if (st.kage >= 0) {
    st.kage += us;
    if (st.kage >= 2400000) st.kage = -1;
  }
  st.kw -= us;
  if (st.kw <= 0) {
    if (st.kage < 0) {
      st.kage = 0;
      st.kwho = ((rnd32() >>> 8) % 3);
    }
    st.kw = 60000000 + Math.floor(((rnd32() >>> 8) * 80000000) / 16777216);
  }

  // where everything is now, Q4
  const rx = 24 + ((st.sq * st.sq) >> 7);
  const ry = (rx * 486) >> 8;
  const cxc = 512 + ((SIN[(st.pcx >>> 20) & 4095] * 96) >> 14);
  const cyc = 1024 + ((SIN[(st.pcy >>> 20) & 4095] * 192) >> 14);
  const hbase = 736 + (((st.hq - 128) * 288) >> 7);
  for (let i = 0; i < 3; i++) {
    st.lx[i] = cxc + ((rx * SIN[((st.px[i] >>> 20) + i * 1365) & 4095]) >> 14);
    st.ly[i] = cyc + ((ry * SIN[(st.py[i] >>> 20) & 4095]) >> 14);
    let h = (hbase * (256 + ((SIN[(st.pb[i] >>> 20) & 4095] * 20) >> 14))) >> 8;
    let g = 256;
    if (st.sage >= 0 && st.swho === i) {
      const s = SURGE[Math.min(12, Math.floor(st.sage / 1000000))];
      h = (h * (256 - ((s * 110) >> 8))) >> 8;
    }
    if (st.kage >= 0 && st.kwho === i) g = FLK[Math.min(15, Math.floor(st.kage / 150000))];
    st.lh[i] = h;
    st.lg[i] = g;
  }
  for (let k = 0; k < NCOL; k++) {
    const a = ((st.pc[k] >>> 20) + CO[k]) & 4095;
    st.cx[k] = OCX[k] * 16 + ((ORX[k] * 16 * SIN[a]) >> 14);
    st.cy[k] = OCY[k] * 16 + ((ORY[k] * 16 * SIN[(a + 1024) & 4095]) >> 14);
  }
  st.init = true;
}

// ---------------------------------------------------------------- draw
const alen = (a, b) => {
  a = a < 0 ? -a : a;
  b = b < 0 ? -b : b;
  return a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3);
};

// one column's shadow from one lamp, painted into that lamp's light: V is what is left of it, 0..255
function shadow(V, off, tm, cx, cy, r, ph, lx, ly, hl) {
  const dxl = cx - lx, dyl = cy - ly;
  const D = isqrt(dxl * dxl + dyl * dyl);
  let hd = hl - ph;
  if (hd < 48) hd = 48;
  const m8 = Math.trunc((ph << 8) / hd);
  let A = (m8 * D) >> 8;
  let R2 = r + ((r * m8) >> 8);
  if (A > AMAX) {
    R2 = r + Math.trunc(((R2 - r) * AMAX) / A);
    A = AMAX;
  }
  let ax, ay;
  if (D < 8) {
    ax = 0;
    ay = 16384;
  } else {
    ax = Math.trunc((dxl * 16384) / D);
    ay = Math.trunc((dyl * 16384) / D);
  }
  const tx = (A * ax) >> 14, ty = (A * ay) >> 14; // the top disc's centre, from the footprint's
  const single = A <= R2 - r;
  const kk = single ? 0 : Math.trunc(((R2 - r) << 14) / A);
  let nseg = single ? 1 : Math.trunc((A + SEGL - 1) / SEGL);
  if (nseg < 1) nseg = 1;
  for (let j = 0; j < nseg; j++) {
    const first = j === 0, last = j === nseg - 1;
    const ulo = first ? -1000000 : j * SEGL;
    const uhi = last ? 1000000 : (j + 1) * SEGL;
    let e0, e1;
    if (single) {
      e0 = -R2;
      e1 = R2;
    } else {
      e0 = first ? -r : ulo;
      e1 = last ? A + R2 : uhi;
    }
    const wm = W0 + ((WK * (e1 > 0 ? e1 : 0)) >> 8);
    // how wide this piece is at its widest: the column's radius where it ends, the top disc's at the far end
    const rm = (single || last ? R2 : r + ((kk * (e1 > 0 ? e1 : 0)) >> 14)) + wm;
    // the four corners of this piece's box, round the axis
    let xmin = 1000000, xmax = -1000000, ymin = 1000000, ymax = -1000000;
    for (let c = 0; c < 4; c++) {
      const u = c & 1 ? e1 : e0, v = c & 2 ? rm : -rm;
      const px = cx + ((u * ax - v * ay) >> 14), py = cy + ((u * ay + v * ax) >> 14);
      if (px < xmin) xmin = px;
      if (px > xmax) xmax = px;
      if (py < ymin) ymin = py;
      if (py > ymax) ymax = py;
    }
    if (single) {
      xmin = cx + tx - rm;
      xmax = cx + tx + rm;
      ymin = cy + ty - rm;
      ymax = cy + ty + rm;
    }
    const x0 = clampi(xmin >> 4, 0, W), x1 = clampi((xmax >> 4) + 1, 0, W);
    const y0 = clampi(ymin >> 4, 0, H), y1 = clampi((ymax >> 4) + 1, 0, H);
    if (xmax < 0 || xmin > W * 16 || ymax < 0 || ymin > H * 16) continue;
    // a shadow that runs mostly down the panel is painted along the band it fills, not the box round it
    const aay = ay < 0 ? -ay : ay;
    const band = aay >= 4096;
    const hx = band ? Math.trunc((rm * 16384) / aay) + 1 : 0;
    const kx = band ? Math.trunc((ax * 65536) / ay) : 0;
    // and one that runs mostly across is painted between the two ends of its piece
    const aax = ax < 0 ? -ax : ax;
    const slab = aax >= 4096;
    let sl0 = 0, sl1 = 0, ky = 0;
    if (slab) {
      // the first piece starts as far behind the column as its disc reaches, the last ends as far past the top's
      const lo = single ? A - R2 - W0 - 8 : first ? -(r + W0 + 8) : ulo;
      const hi = last ? A + R2 + W0 + ((WK * A) >> 8) + 8 : uhi;
      const n0 = Math.trunc((lo * 16384) / ax);
      const n1 = Math.trunc((hi * 16384) / ax);
      sl0 = (n0 < n1 ? n0 : n1) - 16;
      sl1 = (n0 < n1 ? n1 : n0) + 16;
      ky = Math.trunc((ay * 65536) / ax);
    }
    for (let y = y0 + (y0 & 1); y <= y1; y += 2) {
      const dy = (y << 4) + 8 - cy;
      let xa = x0, xb = x1;
      if (band) {
        const dxc = (dy * kx) >> 16;
        const bl = (cx + dxc - hx - 8) >> 4, br = ((cx + dxc + hx - 8) >> 4) + 1;
        if (bl > xa) xa = bl;
        if (br < xb) xb = br;
        if (xa > xb) continue;
      }
      if (slab) {
        const sk = (dy * ky) >> 16;
        const sa = (cx + sl0 - sk - 8) >> 4, sb = ((cx + sl1 - sk - 8) >> 4) + 1;
        if (sa > xa) xa = sa;
        if (sb < xb) xb = sb;
        if (xa > xb) continue;
      }
      xa += xa & 1;
      let dx = (xa << 4) + 8 - cx;
      let ua = dx * ax + dy * ay;
      let va = dy * ax - dx * ay;
      let p = off + (y >> 1) * VS + (xa >> 1);
      for (let x = xa; x <= xb; x += 2, p++, dx += 32, ua += 32 * ax, va -= 32 * ay) {
        const u = ua >> 14;
        if (u < ulo || u >= uhi) continue;
        let d, w;
        if (single) {
          d = alen(dx - tx, dy - ty) - R2;
          w = W0;
        } else if (u < 0) {
          d = alen(dx, dy) - r;
          w = W0;
        } else if (u > A) {
          d = alen(dx - tx, dy - ty) - R2;
          w = W0 + ((WK * A) >> 8);
        } else {
          const v = va >> 14;
          d = (v < 0 ? -v : v) - (r + ((kk * u) >> 14));
          w = W0 + ((WK * u) >> 8);
        }
        if (d >= w) continue;
        const wi = w >> 1;
        let cov = 128 + ((-d * RW[wi < 95 ? wi : 95]) >> 8);
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        V[p] = (V[p] * (256 - ((cov * tm) >> 8))) >> 8;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const V = st.V, MK = st.MK, MC = st.MC, MD = st.MD, UX = st.ux, UY = st.uy;
  V.fill(255);
  MK.fill(0);
  const n = st.nc;

  // each lamp's pool, by height: Q8 light by 32 times the squared distance in pool radii
  const etg = [new Uint16Array(256), new Uint16Array(256), new Uint16Array(256)];
  const inv = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const hl = st.lh[i];
    const q = Math.trunc((736 << 8) / hl);
    const gain = (q * LG[i] * st.lg[i]) >> 16;
    for (let j = 0; j < 256; j++) {
      const e = (ET[j] * gain) >> 8;
      etg[i][j] = e > 1023 ? 1023 : e;
    }
    const rp = (hl * 9) >> 3;
    inv[i] = Math.trunc(33554432 / (rp * rp));
  }

  // the shadows
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < n; k++) {
      const glass = GRK[k] < st.ng;
      const tm = glass ? 256 - GT[GCOL[k]][i] : 256;
      shadow(V, i * VS * VR, tm, st.cx[k], st.cy[k], CR[k], CH[k], st.lx[i], st.ly[i], st.lh[i]);
    }
  }
  // the columns' own tops
  for (let k = 0; k < n; k++) {
    const r = CR[k] + 16, cx = st.cx[k], cy = st.cy[k];
    const ir = IR[k];
    for (let i = 0; i < 3; i++) {
      const dxl = st.lx[i] - cx, dyl = st.ly[i] - cy;
      const D = isqrt(dxl * dxl + dyl * dyl) || 1;
      UX[k * 3 + i] = Math.trunc((dxl * 16384) / D);
      UY[k * 3 + i] = Math.trunc((dyl * 16384) / D);
    }
    const x0 = clampi((cx - r) >> 4, 0, W - 1), x1 = clampi((cx + r) >> 4, 0, W - 1);
    const y0 = clampi((cy - r) >> 4, 0, H - 1), y1 = clampi((cy + r) >> 4, 0, H - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const len = alen((x << 4) + 8 - cx, (y << 4) + 8 - cy);
        const d = len - CR[k];
        let cov = 128 - (d << 3);
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const p = y * W + x;
        MK[p] = k + 1;
        MC[p] = cov;
        const rr = (len * ir) >> 8;
        MD[p] = rr > 255 ? 255 : rr;
      }
    }
  }

  const lx0 = st.lx[0], ly0 = st.ly[0], lx1 = st.lx[1], ly1 = st.ly[1], lx2 = st.lx[2], ly2 = st.ly[2];
  const e0 = etg[0], e1 = etg[1], e2 = etg[2];
  const i0 = inv[0], i1 = inv[1], i2 = inv[2];
  const wf0 = st.lg[0], wf1 = st.lg[1], wf2 = st.lg[2];
  const W2 = VS * VR;
  const P0 = new Int32Array(17), P1 = new Int32Array(17), P2 = new Int32Array(17);
  const L0 = new Int32Array(33), L1 = new Int32Array(33), L2 = new Int32Array(33);
  for (let y = 0; y < H; y++) {
    const Y = (y << 4) + 8;
    const dy0 = (Y - ly0) * (Y - ly0), dy1 = (Y - ly1) * (Y - ly1), dy2 = (Y - ly2) * (Y - ly2);
    // each pool is read every fourth LED and drawn straight between
    for (let q = 0; q <= 16; q++) {
      const X = (q << 6) + 8;
      let j0 = ((((X - lx0) * (X - lx0) + dy0) >> 6) * i0) >> 14;
      let j1 = ((((X - lx1) * (X - lx1) + dy1) >> 6) * i1) >> 14;
      let j2 = ((((X - lx2) * (X - lx2) + dy2) >> 6) * i2) >> 14;
      P0[q] = e0[j0 > 255 ? 255 : j0];
      P1[q] = e1[j1 > 255 ? 255 : j1];
      P2[q] = e2[j2 > 255 ? 255 : j2];
    }
    const bulbRow = dy0 < 2560 || dy1 < 2560 || dy2 < 2560;
    // the light on the floor, read at every second LED across: a pool and what is left of it
    for (let c = 0; c <= 32; c++) {
      const q = c >> 1, h = c & 1;
      const a0 = h ? P0[q] + ((P0[q + 1] - P0[q]) >> 1) : P0[q];
      const a1 = h ? P1[q] + ((P1[q + 1] - P1[q]) >> 1) : P1[q];
      const a2 = h ? P2[q] + ((P2[q + 1] - P2[q]) >> 1) : P2[q];
      // a row between two rows of cells takes the middle of them
      const vc = (y >> 1) * VS + c, vd = (y & 1) * VS;
      const w0 = vd ? (V[vc] + V[vc + vd] + 1) >> 1 : V[vc];
      const w1 = vd ? (V[vc + W2] + V[vc + W2 + vd] + 1) >> 1 : V[vc + W2];
      const w2 = vd ? (V[vc + 2 * W2] + V[vc + 2 * W2 + vd] + 1) >> 1 : V[vc + 2 * W2];
      L0[c] = (a0 * w0) >> 8;
      L1[c] = (a1 * w1) >> 8;
      L2[c] = (a2 * w2) >> 8;
    }
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const X = (x << 4) + 8;
      const c = x >> 1, h = x & 1;
      const fl = FL[p];
      let r = ((h ? (L0[c] + L0[c + 1] + 1) >> 1 : L0[c]) * fl) >> 8;
      let g = ((h ? (L1[c] + L1[c + 1] + 1) >> 1 : L1[c]) * fl) >> 8;
      let b = ((h ? (L2[c] + L2[c + 1] + 1) >> 1 : L2[c]) * fl) >> 8;
      const mk = MK[p];
      if (mk) {
        const q4 = x >> 2, sx = x & 3;
        const a0 = P0[q4] + (((P0[q4 + 1] - P0[q4]) * sx) >> 2);
        const a1 = P1[q4] + (((P1[q4 + 1] - P1[q4]) * sx) >> 2);
        const a2 = P2[q4] + (((P2[q4 + 1] - P2[q4]) * sx) >> 2);
        const k = mk - 1, cov = MC[p], rr = MD[p];
        let tr, tg, tb;
        if (GRK[k] < st.ng) {
          // glass: the pool seen through it, brighter toward its thick rim
          const T = GT[GCOL[k]];
          const rim = 256 + ((rr * rr * rr) >> 17);
          tr = (((a0 * T[0]) >> 8) * rim) >> 8;
          tg = (((a1 * T[1]) >> 8) * rim) >> 8;
          tb = (((a2 * T[2]) >> 8) * rim) >> 8;
        } else {
          // stone: dark, with a crescent of each lamp's colour on the side that faces it
          const dx = X - st.cx[k], dy = Y - st.cy[k];
          const ir = IR[k];
          const u3 = k * 3;
          let f0 = (((dx * UX[u3] + dy * UY[u3]) >> 14) * ir) >> 8;
          let f1 = (((dx * UX[u3 + 1] + dy * UY[u3 + 1]) >> 14) * ir) >> 8;
          let f2 = (((dx * UX[u3 + 2] + dy * UY[u3 + 2]) >> 14) * ir) >> 8;
          const ro = (rr * rr) >> 8;
          f0 = f0 > 0 ? (((f0 * f0) >> 8) * ro) >> 8 : 0;
          f1 = f1 > 0 ? (((f1 * f1) >> 8) * ro) >> 8 : 0;
          f2 = f2 > 0 ? (((f2 * f2) >> 8) * ro) >> 8 : 0;
          tr = (a0 * (24 + f0)) >> 8;
          tg = (a1 * (24 + f1)) >> 8;
          tb = (a2 * (24 + f2)) >> 8;
        }
        r = (r * (256 - cov) + tr * cov) >> 8;
        g = (g * (256 - cov) + tg * cov) >> 8;
        b = (b * (256 - cov) + tb * cov) >> 8;
      }
      // the bulbs, on the few rows a lamp's bulb is on
      if (bulbRow) {
        const d20 = (X - lx0) * (X - lx0) + dy0, d21 = (X - lx1) * (X - lx1) + dy1, d22 = (X - lx2) * (X - lx2) + dy2;
        if (d20 < 2560) {
          const q = (BG[d20 >> 5] * wf0) >> 8;
          r += q;
          g += (q * 150) >> 8;
          b += (q * 150) >> 8;
        }
        if (d21 < 2560) {
          const q = (BG[d21 >> 5] * wf1) >> 8;
          g += q;
          r += (q * 150) >> 8;
          b += (q * 150) >> 8;
        }
        if (d22 < 2560) {
          const q = (BG[d22 >> 5] * wf2) >> 8;
          b += q;
          r += (q * 150) >> 8;
          g += (q * 150) >> 8;
        }
      }
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
