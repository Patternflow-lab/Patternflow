// ===== Patternflow pattern =====
// Title:   Spectrolite Flash
// Family:  labradorescence
// Idea:    A polished slab of labradorite is a mosaic of dark grey crystal grains whose twin lamellae each flash one saturated colour, blue first and then green, gold, orange and red, only while the stone, turned and rocked under a wandering lamp, stands at that grain's own angle, so sparks run from grain to grain across the stone with fine lamella stripes shimmering inside each flash, while black cleavage cracks and dull grains break the mosaic up.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: labradorescence in labradorite, the Finnish variety called spectrolite (plagioclase that unmixed on cooling into twin lamellae a few hundred nanometres apart, so each grain interferes light at its own angle; the optics from memory); the Voronoi mosaic, the merge of cells into grains, the flash profile and the drawing original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Dome=0..1, Rocking=1..3, Fracture=0..1, Inclusions=0..0.6
//
// Knob 1: Dome. The shape of the polished face. At 0, the opening, it is a flat slab: every grain flashes at its own moment as the stone turns and the sparks hop from grain to grain. Turned up, the face rises into a cabochon whose angle changes by up to 150 steps from the middle to the edge (a flash is 82 to 110 steps across), so the flash becomes a band or a patch of colour, blue on one flank and red on the other, that sweeps over the dome and breaks into grains at its rim; the grains' own wobble drops from 75 to 50 steps so the front holds together longer.
// Knob 2: Rocking. How wide the stone is rocked on top of its steady turn: a swing of 40 steps at 1, 80 at 2, the opening, and 120 at 3. A small rock keeps the same grains flashing and fading in place; a wide one runs the colours of each grain from blue towards red and back as the tilt passes it.
// Knob 3: Fracture. How broken the stone is. At 0, the opening, grains are up to five cells of the mosaic each (48 grains, about 180 LED) and there are two black cracks; each step up caps the grain at fewer cells (58, 80, 111 grains) until at 1 every one of the 200 cells is its own grain of about 40 LED and fourteen cleavage cracks cut across them.
// Knob 4: Inclusions. The share of grains that carry no lamellae, 6 percent at the opening and 60 percent at 0.6. A dull grain is a plain grey a little paler than the stone with no colour and no stripes, and throws only a short pale glint when the stone stands at its angle, so a high setting thins the colour out to a few flashes among grey.
//
// The picture. Near-black blue-grey stone, each grain a little different in grey, and over it saturated flashes. A grain is dark until the tilt lies within about 96 steps of its own lean (angle space is a square torus 256 steps across, so any tilt finds about two grains in five in range) and then it takes the colour of its own lamella spacing, blue to red up a 256 step table, shifted along the tilt so a flash opens in one colour and leaves in another. Inside a flash the lamellae are stripes three and a half to six LED apart in the grain's own direction, and they crawl as the tilt changes. A broad soft lamp gloss wanders over the polish, so no part of the stone stays plain.
//
// The clocks. The tilt has two axes. Each is a steady turn round the whole 256 steps (laps of 33 and 53 s, a golden-ratio pair so the turn fills the square evenly), three rocking sines (31, 47 and 72 s on one axis, 38, 54 and 113 s on the other, weights 5, 3 and 2) and a quick tremor (3.4 s of 30 steps on one axis, 5.1 s of 22 on the other) that makes every flash breathe in strength and colour. On top of the pose, the stone twists in its plane over 81 and 159 s, every grain wobbles on two clocks of its own between 23 and 48 s, the flash radius breathes over 70 s, and the lamp has four clocks (44 to 187 s). None of them divides another, and the grains' own clocks keep two frames of the same pose apart.
//
// The twin, spectrolite-flash.h, draws the same frames: the mosaic is built once by a xorshift generator seeded with one 32-bit draw (Math.random here, esp_random() there), everything after is integer arithmetic on tables, and the clocks count microseconds as 32-bit integers.

const W = 64;
const H = 128;
const NP = 8192;
const NF = 200; // cells of the mosaic
const NEMAX = 720; // walls between cells
const NCK = 14; // cleavage cracks

const SIN = new Int16Array(1024); // Q14, 1024 steps a turn
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// spectrum from violet-blue through blue, cyan, green, gold and orange to red, 256 steps
const KEY = [
  [0, 70, 40, 255], [48, 20, 95, 255], [92, 0, 205, 235], [124, 25, 235, 90],
  [166, 255, 215, 20], [206, 255, 115, 10], [255, 255, 35, 40],
];
const PAL = new Uint8Array(256 * 3);
for (let k = 0; k < KEY.length - 1; k++) {
  const a = KEY[k], b = KEY[k + 1];
  for (let i = a[0]; i <= b[0]; i++)
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = a[c + 1] + ((((b[c + 1] - a[c + 1]) * (i - a[0])) / (b[0] - a[0])) | 0);
}
// flash profile on the squared distance in 256ths of the flash radius squared: a plateau and soft shoulders
const PROF = new Uint8Array(256);
for (let q = 0; q < 256; q++) {
  const v = ((256 - q) * (256 - q) * 520) >> 16;
  PROF[q] = v > 255 ? 255 : v;
}
// lamella stripes, one period in 256 steps, about half lit with soft edges
const STRP = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const tri = i < 128 ? i * 2 : (255 - i) * 2;
  STRP[i] = 40 + ((((tri * tri * (765 - 2 * tri)) / 65025 | 0) * 215) >> 8);
}
// gloss falloff
const GA = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const u = 256 - ((i * i) >> 8);
  GA[i] = (u * u) >> 8;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    ready: false, rs: 1,
    lab: new Uint8Array(NP), crk: new Uint8Array(NP),
    sx: new Int16Array(NF), sy: new Int16Array(NF),
    ne: 0, ea: new Uint8Array(NEMAX), eb: new Uint8Array(NEMAX), er: new Uint8Array(NEMAX), eo: new Uint16Array(NEMAX),
    par: new Uint8Array(NF), siz: new Uint8Array(NF), rep: new Uint8Array(NF),
    fldx: new Int16Array(NF), fldy: new Int16Array(NF), jx: new Int16Array(NF), jy: new Int16Array(NF),
    gx: new Uint32Array(NF), gy: new Uint32Array(NF), rx: new Uint8Array(NF), ry: new Uint8Array(NF),
    spc0: new Uint8Array(NF), rnk: new Uint8Array(NF), amp0: new Uint8Array(NF), bl: new Uint8Array(NF), gk0: new Uint8Array(NF),
    cx0: new Int32Array(NF), cy0: new Int32Array(NF), ph0: new Uint16Array(NF),
    // per frame, by cell
    orx: new Int32Array(NF), ory: new Int32Array(NF), spc: new Uint8Array(NF), amp: new Uint8Array(NF),
    cxf: new Int32Array(NF), cyf: new Int32Array(NF), phf: new Int32Array(NF), gkf: new Uint16Array(NF),
    br: new Uint8Array(NF), bg: new Uint8Array(NF), bb: new Uint8Array(NF), bear: new Uint8Array(NF),
    dxt: new Int32Array(W), dyt: new Int32Array(H), gxa: new Int32Array(W), gya: new Int32Array(H),
    cap: -1, nact: 0, k1: 0, k4: 0, tx: 0, ty: 0,
    clk: new Uint32Array(17), w2: 7056, rw: 2377,
  };
  st.clk.set([0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344, 0xa4093822, 0x299f31d0, 0x082efa98, 0xec4e6c89, 0x452821e6, 0x38d01377, 0xbe5466cf, 0x34e90c6c, 0xc0ac29b7, 0xc97c50dd, 0x3f84d5b5, 0xb5470917, 0x9216d5d9]);
  return st;
}

// xorshift32, and a draw below n
function rnx(st) {
  let s = st.rs;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.rs = s;
  return s;
}
const rr = (st, n) => Math.floor((rnx(st) * n) / 4294967296);

// value noise on a lattice with a spacing of 1 << sh
function vnoise(lat, cols, x, y, sh) {
  const m = (1 << sh) - 1, ix = x >> sh, iy = y >> sh;
  let fx = (x & m) << (8 - sh), fy = (y & m) << (8 - sh);
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = lat[iy * cols + ix], b = lat[iy * cols + ix + 1], c = lat[(iy + 1) * cols + ix], d = lat[(iy + 1) * cols + ix + 1];
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function mark(st, x, y, k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  if (st.crk[p] === 0) st.crk[p] = k;
}

function build(st) {
  st.rs = rnd32() | 1;
  // the cell seeds, best of six candidates so no two sit close
  for (let i = 0; i < NF; i++) {
    let bx = 0, by = 0, bd = -1;
    for (let c = 0; c < 6; c++) {
      const x = rr(st, W), y = rr(st, H);
      let dm = 1 << 30;
      for (let j = 0; j < i; j++) {
        const d = (x - st.sx[j]) * (x - st.sx[j]) + (y - st.sy[j]) * (y - st.sy[j]);
        if (d < dm) dm = d;
      }
      if (dm > bd) { bd = dm; bx = x; by = y; }
    }
    st.sx[i] = bx;
    st.sy[i] = by;
  }
  // every LED belongs to the nearest seed
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let best = 1 << 30, id = 0;
      for (let f = 0; f < NF; f++) {
        const d = (x - st.sx[f]) * (x - st.sx[f]) + (y - st.sy[f]) * (y - st.sy[f]);
        if (d < best) { best = d; id = f; }
      }
      st.lab[y * W + x] = id;
    }
  // the walls between cells, each with a rank, in a list sorted by rank; the crack buffer holds the seen-bits meanwhile
  const seen = st.crk;
  const addEdge = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a, idx = lo * NF + hi;
    if (seen[idx >> 3] & (1 << (idx & 7)) || st.ne >= NEMAX) return;
    seen[idx >> 3] |= 1 << (idx & 7);
    st.ea[st.ne] = lo;
    st.eb[st.ne] = hi;
    st.er[st.ne] = rr(st, 256);
    st.ne++;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = st.lab[y * W + x];
      if (x < W - 1 && st.lab[y * W + x + 1] !== a) addEdge(a, st.lab[y * W + x + 1]);
      if (y < H - 1 && st.lab[y * W + W + x] !== a) addEdge(a, st.lab[y * W + W + x]);
    }
  {
    const cnt = new Int32Array(257);
    for (let e = 0; e < st.ne; e++) cnt[st.er[e] + 1]++;
    for (let i = 0; i < 256; i++) cnt[i + 1] += cnt[i];
    for (let e = 0; e < st.ne; e++) st.eo[cnt[st.er[e]]++] = e;
  }
  st.crk.fill(0);
  // the orientation field: value noise on two lattices, and a jitter for every cell
  const la1x = new Int16Array(15), la1y = new Int16Array(15), la2x = new Int16Array(45), la2y = new Int16Array(45);
  for (let i = 0; i < 15; i++) { la1x[i] = rr(st, 256) - 128; la1y[i] = rr(st, 256) - 128; }
  for (let i = 0; i < 45; i++) { la2x[i] = rr(st, 256) - 128; la2y[i] = rr(st, 256) - 128; }
  for (let f = 0; f < NF; f++) {
    st.fldx[f] = vnoise(la1x, 3, st.sx[f], st.sy[f], 5) + (vnoise(la2x, 5, st.sx[f], st.sy[f], 4) >> 1);
    st.fldy[f] = vnoise(la1y, 3, st.sx[f], st.sy[f], 5) + (vnoise(la2y, 5, st.sx[f], st.sy[f], 4) >> 1);
    st.jx[f] = rr(st, 256) - 128;
    st.jy[f] = rr(st, 256) - 128;
    const v = rr(st, 256);
    st.spc0[f] = 8 + ((v * v * 190) >> 16);
    st.rnk[f] = rr(st, 256);
    st.amp0[f] = 195 + rr(st, 61);
    st.bl[f] = rr(st, 17);
    st.gk0[f] = 120 + rr(st, 136);
    const th = rr(st, 1024), fq = (262144 / (14 + rr(st, 10))) | 0;
    st.cx0[f] = (SIN[(th + 256) & 1023] * fq) >> 14;
    st.cy0[f] = (SIN[th] * fq) >> 14;
    st.ph0[f] = rr(st, 65536);
    st.gx[f] = rnx(st);
    st.gy[f] = rnx(st);
    st.rx[f] = 90 + rr(st, 100);
    st.ry[f] = 90 + rr(st, 100);
  }
  // spread the field evenly over the whole turn of angles, so any tilt finds the same share of grains in range
  {
    const tx = Int16Array.from(st.fldx), ty = Int16Array.from(st.fldy);
    for (let f = 0; f < NF; f++) {
      let cx = 0, cy = 0;
      for (let g = 0; g < NF; g++) {
        if (tx[g] < tx[f] || (tx[g] === tx[f] && g < f)) cx++;
        if (ty[g] < ty[f] || (ty[g] === ty[f] && g < f)) cy++;
      }
      st.fldx[f] = (((cx * 256 + 128) / NF) | 0) - 128;
      st.fldy[f] = (((cy * 256 + 128) / NF) | 0) - 128;
    }
  }
  // cleavage cracks: two sets about 86 degrees apart, a little bent, two LED wide
  const a0 = rr(st, 1024);
  for (let k = 0; k < NCK; k++) {
    let x = rr(st, W) << 8, y = rr(st, H) << 8;
    const fam = rr(st, 2);
    let a = (a0 + (fam ? 245 : 0) + rr(st, 41) - 20) & 1023;
    const len = 12 + rr(st, 30), drift = rr(st, 7) - 3;
    for (let s = 0; s < len; s++) {
      const cs = SIN[(a + 256) & 1023], sn = SIN[a & 1023], xi = x >> 8, yi = y >> 8;
      mark(st, xi, yi, k + 1);
      if ((cs < 0 ? -cs : cs) > (sn < 0 ? -sn : sn)) mark(st, xi, yi + 1, k + 1);
      else mark(st, xi + 1, yi, k + 1);
      x += cs >> 6;
      y += sn >> 6;
      if (s % 4 === 3) a = (a + drift) & 1023;
    }
  }
  st.ready = true;
}

// merge cells into grains, walls in rank order, a grain never past cap cells
function merge(st, cap) {
  for (let f = 0; f < NF; f++) { st.par[f] = f; st.siz[f] = 1; }
  const find = (a) => {
    while (st.par[a] !== a) { st.par[a] = st.par[st.par[a]]; a = st.par[a]; }
    return a;
  };
  for (let i = 0; i < st.ne; i++) {
    const e = st.eo[i], ra = find(st.ea[e]), rb = find(st.eb[e]);
    if (ra !== rb && st.siz[ra] + st.siz[rb] <= cap) { st.par[rb] = ra; st.siz[ra] += st.siz[rb]; }
  }
  for (let f = 0; f < NF; f++) st.rep[f] = find(f);
  st.cap = cap;
}

export function setup(params) {
  params.st = newState();
  build(params.st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.ready) build(st);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1 ? 1 : kv[1] > 3 ? 3 : kv[1];
  const k3 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 0.6 ? 0.6 : kv[3];
  const dk = Math.floor(k1 * 256);
  const amp = Math.floor(k2 * 40 + 0.5);
  const cap = 1 + Math.floor((1 - k3) * 4 + 0.5);
  st.nact = 2 + Math.floor(k3 * 12 + 0.5);
  const thr4 = Math.floor(k4 * 256);
  if (cap !== st.cap) merge(st, cap);

  const us = Math.round(dt * 1e6);
  const c = st.clk;
  c[0] = (c[0] + Math.imul(us, 138)) >>> 0;
  c[1] = (c[1] + Math.imul(us, 91)) >>> 0;
  c[2] = (c[2] + Math.imul(us, 60)) >>> 0;
  c[3] = (c[3] + Math.imul(us, 113)) >>> 0;
  c[4] = (c[4] + Math.imul(us, 79)) >>> 0;
  c[5] = (c[5] + Math.imul(us, 38)) >>> 0;
  c[6] = (c[6] + Math.imul(us, 53)) >>> 0;
  c[7] = (c[7] + Math.imul(us, 27)) >>> 0;
  c[8] = (c[8] + Math.imul(us, 67)) >>> 0;
  c[9] = (c[9] + Math.imul(us, 41)) >>> 0;
  c[10] = (c[10] + Math.imul(us, 23)) >>> 0;
  c[11] = (c[11] + Math.imul(us, 97)) >>> 0;
  c[12] = (c[12] + Math.imul(us, 1263)) >>> 0;
  c[13] = (c[13] + Math.imul(us, 842)) >>> 0;
  c[14] = (c[14] + Math.imul(us, 131)) >>> 0;
  c[15] = (c[15] + Math.imul(us, 81)) >>> 0;
  c[16] = (c[16] + Math.imul(us, 61)) >>> 0;
  const S = (i) => SIN[c[i] >>> 22];

  // the pose of the stone: two tilts, a twist in its plane, and the lamp
  const tx = (((S(0) * 5 + S(1) * 3 + S(2) * 2) / 10) | 0) * amp;
  const ty = (((S(3) * 5 + S(4) * 3 + S(5) * 2) / 10) | 0) * amp;
  const TX = (c[14] >>> 24) + (tx >> 14) + ((30 * S(12)) >> 14);
  const TY = (c[15] >>> 24) + (ty >> 14) + ((22 * S(13)) >> 14);
  const wr = 96 + ((7 * S(16)) >> 14);
  st.w2 = wr * wr;
  st.rw = (16777216 / st.w2) | 0;
  const az = (((S(6) * 3 + S(7) * 2) / 5) | 0) * 50 >> 14;
  const ca = SIN[(az + 256) & 1023], sa = SIN[az & 1023];
  const lx = 32 + ((24 * S(8) + 18 * S(9)) >> 14);
  const ly = 64 + ((50 * S(10) + 40 * S(11)) >> 14);
  st.tx = TX;
  st.ty = TY;

  // the cells: where each grain leans now, its colour, its stripes
  const fa = 256, ja = 60, aw = 75 - ((dk * 25) >> 8);
  for (let f = 0; f < NF; f++) {
    st.gx[f] = (st.gx[f] + Math.imul(us, st.rx[f])) >>> 0;
    st.gy[f] = (st.gy[f] + Math.imul(us, st.ry[f])) >>> 0;
  }
  for (let f = 0; f < NF; f++) {
    const r = st.rep[f];
    const ox0 = (st.fldx[r] * fa + st.jx[r] * ja) >> 8, oy0 = (st.fldy[r] * fa + st.jy[r] * ja) >> 8;
    const ox = ((ox0 * ca - oy0 * sa) >> 14) + ((aw * SIN[st.gx[r] >>> 22]) >> 14), oy = ((ox0 * sa + oy0 * ca) >> 14) + ((aw * SIN[st.gy[r] >>> 22]) >> 14);
    st.orx[f] = ox;
    st.ory[f] = oy;
    const bear = st.rnk[r] < thr4 ? 0 : 1;
    st.bear[f] = bear;
    st.spc[f] = st.spc0[r];
    st.amp[f] = bear ? st.amp0[r] : 90;
    st.cxf[f] = st.cx0[r];
    st.cyf[f] = st.cy0[r];
    st.phf[f] = (st.ph0[r] + (TX - ox) * 2560 + (TY - oy) * 1792) & 0xffff;
    st.gkf[f] = st.gk0[r] * 40;
    const L = st.bl[r];
    if (bear) {
      const l = 22 + L;
      st.br[f] = (l * 205) >> 8;
      st.bg[f] = (l * 235) >> 8;
      st.bb[f] = (l * 287) >> 8;
    } else {
      const l = 34 + L;
      st.br[f] = (l * 240) >> 8;
      st.bg[f] = (l * 248) >> 8;
      st.bb[f] = l;
    }
  }
  // the dome's lean from the middle to the edge, and the lamp's gloss, one axis at a time
  for (let x = 0; x < W; x++) {
    st.dxt[x] = TX + (((x - 32) * dk * 75) >> 12);
    const i = (Math.abs(x - lx) * 410) >> 6;
    st.gxa[x] = GA[i > 255 ? 255 : i];
  }
  for (let y = 0; y < H; y++) {
    st.dyt[y] = TY + (((y - 64) * dk * 75) >> 13);
    const i = (Math.abs(y - ly) * 205) >> 6;
    st.gya[y] = GA[i > 255 ? 255 : i];
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const lab = st.lab, crk = st.crk, nact = st.nact, w2 = st.w2, rw = st.rw;
  for (let y = 0; y < H; y++) {
    const dyt = st.dyt[y], gy = st.gya[y];
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const ck = crk[p];
      if (ck !== 0 && ck <= nact) {
        display.setPixel(x, y, 3, 4, 7);
        continue;
      }
      const g = lab[p];
      const gv = (((st.gxa[x] * gy) >> 8) * st.gkf[g]) >> 16;
      let r = st.br[g] + ((gv * 200) >> 8), gg = st.bg[g] + ((gv * 236) >> 8), b = st.bb[g] + gv;
      const dx = ((st.dxt[x] - st.orx[g] + 128) & 255) - 128, dy = ((dyt - st.ory[g] + 128) & 255) - 128;
      const d2 = dx * dx + dy * dy;
      if (d2 < w2) {
        const q = (d2 * rw) >> 16;
        if (st.bear[g]) {
          let ci = st.spc[g] + ((dx * 3 + dy) >> 2);
          ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
          const u = (x * st.cxf[g] + y * st.cyf[g] + st.phf[g]) & 0xffff;
          const a = (((PROF[q] * STRP[u >> 8]) >> 8) * st.amp[g]) >> 8;
          r += (PAL[ci * 3] * a) >> 8;
          gg += (PAL[ci * 3 + 1] * a) >> 8;
          b += (PAL[ci * 3 + 2] * a) >> 8;
        } else {
          const q2 = q * 2 > 255 ? 255 : q * 2;
          const a = (PROF[q2] * st.amp[g]) >> 8;
          r += (165 * a) >> 8;
          gg += (178 * a) >> 8;
          b += (196 * a) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
}
