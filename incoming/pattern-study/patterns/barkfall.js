// ===== Patternflow pattern =====
// Title:   Barkfall
// Family:  barkshed
// Idea:    A tree that sheds its bark in pieces: a plate cracks round its rim, lifts from one end and rolls away to hang or fall, the bare skin under it comes out bright and darkens over the next minutes, so the trunk is always a jigsaw of patches of different ages, from the cream and olive of a plane tree to the green, blue, purple and orange stripes of a rainbow gum.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: exfoliating bark (Platanus, Eucalyptus deglupta, Arbutus), where the cork of a growing trunk splits into plates that the tree drops, each newly bared patch of inner bark then ageing through its own run of colours; original code, pattern round 498
// Round:   498
// ===============================
// @matrix 64x128
// @knobs Tree=-1..1, Plates=0..4, Shed=-1..1, Curl=-1..1
//
// Knob 1: Tree. Whose bark it is: at -1 a plane tree's, broad round plates that age from cream to olive and grey, at the opening a rainbow gum's, upright ovals that age from lime through green, teal, blue and purple to orange, at 1 a madrone's, long ribbons that peel up the whole trunk and age from yellow-green to cinnamon and red.
// Knob 2: Plates. How big the pieces are: at 0 a few plates as wide as half the trunk, at the opening a hand's width, at 4 small flakes everywhere.
// Knob 3: Shed. How often the tree sheds: at -1 seldom, so most of the trunk is old weathered bark with a few bright scars, at the opening a piece every few seconds, at 1 all the time, so most of the trunk is fresh and bright.
// Knob 4: Curl. What a peeled piece does, and how far the rims of the old plates lift: at -1 it crumbles at once into chips that tumble down and the plates lie flat, at the opening it rolls up, hangs a few seconds and drops, at 1 it rolls into a long tatter that hangs for a minute or two and sways, and every old plate's rim stands off the trunk with a lit lip and a deep shadow under it, so the trunk goes shaggy.
//
// What the picture is. A trunk the width of half the panel with two thinner ones behind it, lit from the left, against dark leaves. Every LED of bark remembers the moment it was bared, and its colour is read from a ramp of age. A shedding piece is a blob with a rough rim laid over the oldest bark it can find: its rim darkens into a crack, then a front sweeps across it from one end, rolling the old bark up into a pale curl and baring new bark behind it, which sits in the curl's shadow for a moment. The rolled piece hangs from where the front stopped and swings in the wind, or breaks into chips. Where a patch meets older bark the older plate's rim catches the light on its lit side and throws a shadow on the other, thin when the plates lie flat and two LEDs deep when Curl lifts them. Wind wanders, and every minute or two a gust sets the tatters swinging and shakes loose a run of pieces.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, sixty a second
const PRESTEPS = 1200; // steps run before the first frame, 20 s
const L = 6000; // steps the bark takes to age through the whole ramp, 100 s
const INVL = 2796; // (256 << 16) / L
const TAU = 3600; // steps between two barings of one LED on average at the opening
const THR = 120; // steps two neighbours' barings must differ by to show a plate edge
const NPEEL = 10;
const NT = 24; // tatters at most
const NC = 64; // chips at most
const LW = 16; // the light, a quarter size each way
const LH = 32;

// -------- tables --------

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
const sinA = (a) => SIN[(a >> 8) & 4095]; // a in 2^20ths of a turn, 16384 at the top

function isqrt(v) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const smooth = (f) => (f * f * (768 - 2 * f)) >> 16; // f 0..256, smoothstep

// a smooth noise that wraps at 64 x 128, two octaves
const NZ = new Uint8Array(N);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let o = 0; o < 2; o++) {
        const c = o === 0 ? 8 : 4; // LEDs a cell
        const cw = W / c;
        const ch = H / c;
        const gx = Math.floor(x / c);
        const gy = Math.floor(y / c);
        const fx = smooth(((x - gx * c) * 256 + 128) / c | 0);
        const fy = smooth(((y - gy * c) * 256 + 128) / c | 0);
        const a = hash(gx + o * 101, gy + o * 211) & 255;
        const b = hash(((gx + 1) % cw) + o * 101, gy + o * 211) & 255;
        const cc = hash(gx + o * 101, ((gy + 1) % ch) + o * 211) & 255;
        const d = hash(((gx + 1) % cw) + o * 101, ((gy + 1) % ch) + o * 211) & 255;
        const top = a + (((b - a) * fx) >> 8);
        const bot = cc + (((d - cc) * fx) >> 8);
        v += (top + (((bot - top) * fy) >> 8)) * (o === 0 ? 2 : 1);
      }
      v = ((v / 3 | 0) - 128) * 2 + 128; // stretch the contrast
      NZ[y * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
}

// the trunks: which one an LED shows, how it is lit, the grain of its bark
const TID = new Uint8Array(N); // 0 leaves, 1 the near trunk, 2 and 3 the trunks behind
const SH = new Uint8Array(N);
const FIB = new Uint8Array(N);
const BGC = new Uint8Array(N * 3);
let AREA = 0;
{
  for (let y = 0; y < H; y++) {
    const cxs = [
      29 * 256 + ((SIN[(y * 20 + 700) & 4095] * 768) >> 14),
      59 * 256 + 64 + ((SIN[(y * 13 + 1900) & 4095] * 256) >> 14),
      2 * 256 + ((SIN[(y * 17 + 300) & 4095] * 192) >> 14),
    ];
    const rs = [19 * 256 + y * 3, 5 * 256 + 128, 3 * 256 + 192];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const X8 = x * 256 + 128;
      let t = 0;
      let u = 0;
      for (let k = 0; k < 3; k++) {
        const d = X8 - cxs[k];
        if (d > -rs[k] && d < rs[k]) {
          t = k + 1;
          u = ((d * 256) / rs[k]) | 0;
          break;
        }
      }
      TID[i] = t;
      if (t) {
        AREA++;
        const nz = isqrt(65536 - u * u); // the facing, 256 square on
        let dot = (-128 * u + 222 * nz) >> 8; // light from the left and the front
        if (dot < 0) dot = 0;
        let s = 120 + ((dot * 150) >> 8);
        s = (s * (150 + ((nz * 9) >> 4))) >> 8; // the round edge falls off
        if (t > 1) s = (s * 170) >> 8;
        SH[i] = s > 255 ? 255 : s;
        // fibres running up the trunk, a few short dark lenticels across them
        const cy = y + (hash(x, 7) & 63);
        const g0 = cy >> 3;
        const fy = smooth(((cy & 7) * 256 + 128) >> 3);
        const a = hash(x, g0) & 255;
        const b = hash(x, g0 + 1) & 255;
        let f = 184 + ((((a + (((b - a) * fy) >> 8)) - 128) * 72) >> 8);
        if ((hash(x >> 1, y * 3 + 11) & 255) < 5) f = (f * 190) >> 8;
        FIB[i] = f > 255 ? 255 : f;
      } else {
        // leaves far off against a pale sky, lighter toward the top
        const n = NZ[(((y >> 1) + 40) & 127) * W + (((x >> 1) + 23) & 63)];
        const sky = 130 - ((y * 5) >> 3);
        let v = sky + (((n - 128) * 40) >> 8);
        if (v < 24) v = 24;
        BGC[i * 3] = (v * 150) >> 8;
        BGC[i * 3 + 1] = (v * 190) >> 8;
        BGC[i * 3 + 2] = (v * 170) >> 8;
      }
    }
  }
}

// a ramp of age for each of three barks, eight stops at the same places
const STOP = [0, 35, 80, 120, 160, 200, 230, 255];
const PLANE = [238, 230, 172, 220, 220, 130, 180, 186, 100, 150, 160, 100, 130, 138, 108, 122, 116, 92, 108, 98, 80, 96, 84, 70];
const GUM = [176, 224, 92, 96, 190, 84, 62, 156, 132, 86, 112, 170, 128, 88, 150, 158, 74, 84, 196, 126, 70, 142, 110, 86];
const MADRONE = [214, 226, 96, 222, 196, 70, 226, 150, 60, 210, 110, 56, 188, 76, 52, 150, 58, 48, 120, 56, 46, 104, 60, 50];
const INNER = [236, 226, 196]; // the pale underside of a rolled piece
const DEAD = [150, 118, 84]; // bark that has come away dries toward this

// -------- state --------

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

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    now: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    rk1: -99999, // the Tree the ramp was built for
    ek4: -99999, // the Curl the edges were built for
    acc: 0, // shedding, in 65536ths of a piece
    inc: 0,
    wa: 0, // wind phases, 2^20ths of a turn
    wb: 0,
    wc: 0,
    wind: 0,
    gust: 0, // 0..256
    gustT: 0, // steps to the next gust
    gustS: 0, // steps into the gust, 0 when none
    gustL: 0,
    bigT: 0, // steps to the next big piece
    lx: 0, // the light's drift, 256ths of an LED
    ly: 0,
    birth: new Int32Array(N),
    tone: new Uint8Array(N),
    mul: new Uint16Array(N),
    pq: new Uint8Array(N), // where a piece's front reaches this LED, 0 when no piece lies on it
    psl: new Uint8Array(N), // which piece, and 128 on its rim
    // dirty box for edges
    dx0: W,
    dy0: H,
    dx1: -1,
    dy1: -1,
    // pieces
    pa: new Int32Array(NPEEL), // 0 none, 1 cracking, 2 rolling
    pt: new Int32Array(NPEEL),
    pP: new Int32Array(NPEEL), // the front, 0..65536
    pv: new Int32Array(NPEEL),
    pb: new Int32Array(NPEEL), // the curl's width in front units
    pc: new Int32Array(NPEEL), // crack steps
    px0: new Int32Array(NPEEL),
    py0: new Int32Array(NPEEL),
    px1: new Int32Array(NPEEL),
    py1: new Int32Array(NPEEL),
    sx0: new Int32Array(NPEEL), // the box of what is still to peel
    sy0: new Int32Array(NPEEL),
    sx1: new Int32Array(NPEEL),
    sy1: new Int32Array(NPEEL),
    ptone: new Int32Array(NPEEL),
    pold: new Int32Array(NPEEL), // the age stop of the old bark it peels
    pax: new Int32Array(NPEEL), // where it ends, 256ths of an LED
    pay: new Int32Array(NPEEL),
    plen: new Int32Array(NPEEL),
    pwid: new Int32Array(NPEEL),
    // tatters
    ta: new Int32Array(NT), // 0 none, 1 hanging, 2 falling
    tx: new Int32Array(NT),
    ty: new Int32Array(NT),
    tvx: new Int32Array(NT),
    tvy: new Int32Array(NT),
    tl: new Int32Array(NT), // length, 256ths of an LED
    tw: new Int32Array(NT), // half width
    tang: new Int32Array(NT), // angle from hanging straight down, 65536ths of a turn
    tav: new Int32Array(NT),
    tcol: new Int32Array(NT),
    tlife: new Int32Array(NT),
    // chips
    ca: new Int32Array(NC),
    cx: new Int32Array(NC),
    cy: new Int32Array(NC),
    cvx: new Int32Array(NC),
    cvy: new Int32Array(NC),
    cph: new Int32Array(NC),
    cpv: new Int32Array(NC),
    ccol: new Int32Array(NC),
    ramp: new Int32Array(256 * 3), // the colour by age, for the Tree it was built for
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a value along a knob from -4096..4096, in 10 spans
function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

const SIZE = [3328, 3072, 2816, 2509, 2202, 1894, 1638, 1382, 1152, 947, 768]; // a piece's radius by Plates, 256ths of an LED
const RXF = [294, 280, 266, 250, 230, 205, 180, 160, 140, 122, 108]; // across, by Tree, 256ths
const RYF = [243, 260, 290, 330, 370, 410, 500, 620, 780, 920, 1075]; // along the trunk
const SPREAD = [2048, 1700, 1400, 1100, 850, 700, 520, 380, 260, 170, 120]; // how far from straight up a piece peels, 4096ths of a turn
const LENF = [110, 115, 120, 130, 140, 150, 165, 180, 195, 205, 210]; // a rolled piece's length against the piece, by Tree
const SHEDM = [64, 84, 111, 147, 194, 256, 338, 446, 588, 776, 1024]; // by Shed
const HANG = [0, 0, 20, 60, 120, 200, 400, 800, 1600, 3200, 5400]; // steps a rolled piece hangs, by Curl
const SHADE = [226, 216, 206, 196, 186, 176, 160, 146, 134, 122, 112]; // under an older plate's rim, by Curl
const LIFT = [262, 270, 280, 290, 300, 310, 330, 352, 374, 396, 420]; // an older plate's rim catching the light
const WIDE = [0, 0, 0, 0, 0, 0, 80, 150, 210, 256, 256]; // how much a lifted rim reaches a second LED
const TLEN = [200, 205, 210, 220, 235, 256, 280, 305, 330, 355, 384]; // a tatter's length against the rolled piece
const TPROB = [0, 0, 40, 100, 160, 200, 230, 250, 256, 256, 256]; // the chance it rolls rather than crumbles, by Curl

function rebuildRamp(st, ramp) {
  if (st.rk1 === st.k1) return;
  st.rk1 = st.k1;
  const k = st.k1;
  const lo = k < 0 ? PLANE : GUM;
  const hi = k < 0 ? GUM : MADRONE;
  const f = k < 0 ? (k + 4096) >> 4 : k >> 4; // 0..256
  let s = 0;
  for (let i = 0; i < 256; i++) {
    while (s < 6 && i > STOP[s + 1]) s++;
    const g = (((i - STOP[s]) * 256) / (STOP[s + 1] - STOP[s])) | 0;
    for (let c = 0; c < 3; c++) {
      const a = lo[s * 3 + c] + (((hi[s * 3 + c] - lo[s * 3 + c]) * f) >> 8);
      const b = lo[s * 3 + 3 + c] + (((hi[s * 3 + 3 + c] - lo[s * 3 + 3 + c]) * f) >> 8);
      ramp[i * 3 + c] = a + (((b - a) * g) >> 8);
    }
  }
}

function setRate(st) {
  const s = lerpK(SIZE, st.k2 - 4096);
  const rx = (s * lerpK(RXF, st.k1)) >> 8;
  const ry = (s * lerpK(RYF, st.k1)) >> 8;
  const area = (804 * ((rx * ry) >> 8)) >> 8; // 256ths of a square LED
  const num = AREA * lerpK(SHEDM, st.k3);
  st.inc = ((((num * 256) / area) | 0) * 256 / TAU) | 0;
}

// -------- pieces --------

function oldestSpot(st, tries) {
  let best = -1;
  let bb = 0;
  for (let k = 0; k < tries; k++) {
    let i = -1;
    for (let a = 0; a < 8 && i < 0; a++) {
      const j = rndInt(st, N);
      if (TID[j]) i = j;
    }
    if (i < 0) continue;
    if (best < 0 || st.birth[i] < bb) {
      best = i;
      bb = st.birth[i];
    }
  }
  return best;
}

// lays a piece over the bark round LED c; with slot < 0 it is bared at once at time bt
function lay(st, c, slot, bt, big) {
  const cx = (c % W) * 256 + 128;
  const cy = ((c / W) | 0) * 256 + 128;
  const tid = TID[c];
  let s = (lerpK(SIZE, st.k2 - 4096) * (180 + rndInt(st, 152))) >> 8;
  if (big) s = (s * 512) >> 8;
  const rx = Math.max(300, (s * lerpK(RXF, st.k1)) >> 8);
  const ry = Math.max(300, (s * lerpK(RYF, st.k1)) >> 8);
  const rx2 = (rx * rx) >> 8;
  const ry2 = (ry * ry) >> 8;
  const spread = lerpK(SPREAD, st.k1);
  const a = (rndInt(st, 2 * spread + 1) - spread) & 4095;
  const dx = SIN[a] >> 6; // the way the front runs, 256 long
  const dy = -(SIN[(a + 1024) & 4095] >> 6);
  let ext = isqrt(((rx * dx) >> 8) * ((rx * dx) >> 8) + ((ry * dy) >> 8) * ((ry * dy) >> 8));
  ext = (ext * 296) >> 8;
  if (ext < 256) ext = 256;
  const ox = rndInt(st, 64);
  const oy = rndInt(st, 128);
  const tone = rndInt(st, 256);
  const bx = (rx * 3) >> 1;
  const by = (ry * 3) >> 1;
  const x0 = Math.max(0, (cx - bx) >> 8);
  const x1 = Math.min(W - 1, (cx + bx) >> 8);
  const y0 = Math.max(0, (cy - by) >> 8);
  const y1 = Math.min(H - 1, (cy + by) >> 8);
  const rim = Math.min(200, ((512 * 256) / Math.min(rx, ry)) | 0);
  let n = 0;
  let mx0 = W;
  let my0 = H;
  let mx1 = -1;
  let my1 = -1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (TID[i] !== tid || st.pq[i]) continue;
      const ex = x * 256 + 128 - cx;
      const ey = y * 256 + 128 - cy;
      let q = ((((ex * ex) >> 8) * 256) / rx2 | 0) + ((((ey * ey) >> 8) * 256) / ry2 | 0);
      q += ((NZ[((y + oy) & 127) * W + ((x + ox) & 63)] - 128) * 110) >> 7;
      if (q >= 256) continue;
      n++;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
      if (slot < 0) {
        st.birth[i] = bt;
        st.tone[i] = tone;
        continue;
      }
      let p = 128 + ((((ex * dx + ey * dy) >> 8) * 127) / ext | 0);
      if (p < 1) p = 1;
      if (p > 255) p = 255;
      st.pq[i] = p;
      st.psl[i] = slot | (q >= 256 - rim ? 128 : 0);
    }
  if (slot < 0) {
    if (n) dirty(st, mx0, my0, mx1, my1);
    return n;
  }
  const extL = ext >> 8;
  st.pa[slot] = 1;
  st.pt[slot] = 0;
  st.pP[slot] = 0;
  st.pc[slot] = 30 + rndInt(st, 30);
  st.pv[slot] = (65536 / (40 + extL * 6)) | 0;
  st.pb[slot] = Math.min(16000, ((2 * 127 * 256) / Math.max(1, extL)) | 0);
  st.px0[slot] = st.sx0[slot] = mx0;
  st.py0[slot] = st.sy0[slot] = my0;
  st.px1[slot] = st.sx1[slot] = mx1;
  st.py1[slot] = st.sy1[slot] = my1;
  st.ptone[slot] = tone;
  const age = st.now - st.birth[c];
  st.pold[slot] = age >= L ? 255 : (age * INVL) >> 16;
  st.pax[slot] = cx + ((dx * ext) >> 8);
  st.pay[slot] = cy + ((dy * ext) >> 8);
  st.plen[slot] = (((2 * ext) >> 8) * lerpK(LENF, st.k1)) >> 0;
  let w = (Math.min(rx, ry) * 80) >> 8;
  if (w < 300) w = 300;
  if (w > 680) w = 680;
  st.pwid[slot] = w;
  if (n === 0) st.pa[slot] = 0;
  return n;
}

function dirty(st, x0, y0, x1, y1) {
  if (x0 < st.dx0) st.dx0 = x0;
  if (y0 < st.dy0) st.dy0 = y0;
  if (x1 > st.dx1) st.dx1 = x1;
  if (y1 > st.dy1) st.dy1 = y1;
}

// the plate edges and each LED's fixed brightness, over a box that changed and two LEDs round it
function settleBox(st, bx0, by0, bx1, by1) {
  const x0 = Math.max(0, bx0 - 2);
  const y0 = Math.max(0, by0 - 2);
  const x1 = Math.min(W - 1, bx1 + 2);
  const y1 = Math.min(H - 1, by1 + 2);
  const shade = lerpK(SHADE, st.k4);
  const lift = lerpK(LIFT, st.k4);
  const wide = lerpK(WIDE, st.k4);
  const B = st.birth;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      const t = TID[i];
      if (!t) continue;
      const b = B[i];
      let e = 256;
      let lo = 0;
      let hi = 0;
      if (x > 0 && TID[i - 1] === t) {
        const d = B[i - 1] - b;
        if (d < -THR) lo = 1;
        else if (d > THR) hi = 1;
      }
      if (y > 0 && TID[i - W] === t) {
        const d = B[i - W] - b;
        if (d < -THR) lo = 1;
        else if (d > THR) hi = 1;
      }
      if (lo) e = shade; // in the shadow of an older plate's rim
      else if (hi) e = lift; // the rim of an older plate, catching the light
      else if (wide) {
        // a rim curled up off the trunk reaches one LED further
        if (x > 1 && TID[i - 2] === t) {
          const d = B[i - 2] - b;
          if (d < -THR) lo = 1;
          else if (d > THR) hi = 1;
        }
        if (y > 1 && TID[i - 2 * W] === t) {
          const d = B[i - 2 * W] - b;
          if (d < -THR) lo = 1;
          else if (d > THR) hi = 1;
        }
        if (lo) e = 256 - (((256 - shade) * wide) >> 9);
        else if (hi) e = 256 + (((lift - 256) * wide) >> 9);
      }
      st.mul[i] = (((SH[i] * e) >> 8) * (232 + (st.tone[i] >> 3))) >> 8;
    }
}

function settle(st) {
  if (st.dx1 < 0) return;
  settleBox(st, st.dx0, st.dy0, st.dx1, st.dy1);
  st.dx0 = W;
  st.dy0 = H;
  st.dx1 = -1;
  st.dy1 = -1;
}

function spawnTatter(st, s) {
  let j = -1;
  for (let k = 0; k < NT; k++)
    if (!st.ta[k]) {
      j = k;
      break;
    }
  if (j < 0) {
    // the one that has hung longest lets go
    let lo = 1 << 30;
    for (let k = 0; k < NT; k++)
      if (st.ta[k] === 1 && st.tlife[k] < lo) {
        lo = st.tlife[k];
        j = k;
      }
    if (j < 0) return;
  }
  st.ta[j] = 1;
  st.tx[j] = st.pax[s];
  st.ty[j] = st.pay[s];
  st.tvx[j] = 0;
  st.tvy[j] = 0;
  st.tl[j] = Math.max(512, (st.plen[s] * lerpK(TLEN, st.k4)) >> 8);
  st.tw[j] = st.pwid[s];
  st.tang[j] = rndInt(st, 4000) - 2000;
  st.tav[j] = 0;
  st.tcol[j] = st.pold[s];
  st.tlife[j] = (lerpK(HANG, st.k4) * (192 + rndInt(st, 128))) >> 8;
}

function spawnChips(st, s) {
  const n = 2 + Math.min(4, (st.plen[s] >> 8) >> 2);
  for (let k = 0; k < n; k++) {
    let j = -1;
    for (let m = 0; m < NC; m++)
      if (!st.ca[m]) {
        j = m;
        break;
      }
    if (j < 0) return;
    const x0 = st.px0[s] * 256;
    const y0 = st.py0[s] * 256;
    st.ca[j] = 1;
    st.cx[j] = x0 + rndInt(st, (st.px1[s] - st.px0[s] + 1) * 256);
    st.cy[j] = y0 + rndInt(st, (st.py1[s] - st.py0[s] + 1) * 256);
    st.cvx[j] = rndInt(st, 120) - 60;
    st.cvy[j] = -rndInt(st, 60);
    st.cph[j] = rndInt(st, 4096);
    st.cpv[j] = 70 + rndInt(st, 140);
    st.ccol[j] = st.pold[s];
  }
}

function step(st) {
  st.now++;
  const now = st.now;
  // wind: two slow swells and a flutter, and now and then a gust
  st.wa = (st.wa + 760) & 1048575;
  st.wb = (st.wb + 286) & 1048575;
  st.wc = (st.wc + 2394) & 1048575;
  if (st.gustS === 0) {
    if (--st.gustT <= 0) {
      st.gustS = 1;
      st.gustL = 360 + rndInt(st, 360);
    }
  } else {
    st.gustS++;
    const g = st.gustS;
    const l = st.gustL;
    st.gust = g < 120 ? (g * 256) / 120 | 0 : g < l - 180 ? 256 : g < l ? (((l - g) * 256) / 180) | 0 : 0;
    if (g >= l) {
      st.gustS = 0;
      st.gust = 0;
      st.gustT = 3000 + rndInt(st, 5400);
    }
  }
  st.wind = ((sinA(st.wa) * 60 + sinA(st.wb) * 90 + sinA(st.wc) * 20) >> 14) + ((st.gust * (140 + (sinA(st.wc * 3) >> 8))) >> 8);
  st.lx = (st.lx + 6 + (st.wind >> 5)) & 16383;
  st.ly = (st.ly + 3) & 32767;

  // shedding
  let inc = st.inc;
  if (st.gust) inc += (inc * st.gust) >> 7;
  st.acc += inc;
  while (st.acc >= 65536) {
    st.acc -= 65536;
    let slot = -1;
    for (let k = 0; k < NPEEL; k++)
      if (!st.pa[k]) {
        slot = k;
        break;
      }
    if (slot < 0) break;
    const c = oldestSpot(st, 3);
    if (c >= 0 && !st.pq[c]) lay(st, c, slot, 0, 0);
  }
  if (--st.bigT <= 0) {
    st.bigT = 7200 + rndInt(st, 7200);
    for (let k = 0; k < NPEEL; k++)
      if (!st.pa[k]) {
        const c = oldestSpot(st, 4);
        if (c >= 0 && TID[c] === 1 && !st.pq[c]) lay(st, c, k, 0, 1);
        break;
      }
  }

  // the pieces crack, then roll
  for (let s = 0; s < NPEEL; s++) {
    if (!st.pa[s]) continue;
    if (st.pa[s] === 1) {
      if (++st.pt[s] >= st.pc[s]) st.pa[s] = 2;
      continue;
    }
    st.pP[s] += st.pv[s];
    const P = st.pP[s];
    const done = P >= 65536 + st.pb[s];
    let cx0 = W;
    let cy0 = H;
    let cx1 = -1;
    let cy1 = -1;
    let rx0 = W;
    let ry0 = H;
    let rx1 = -1;
    let ry1 = -1;
    for (let y = st.sy0[s]; y <= st.sy1[s]; y++)
      for (let x = st.sx0[s]; x <= st.sx1[s]; x++) {
        const i = y * W + x;
        const q = st.pq[i];
        if (!q || (st.psl[i] & 127) !== s) continue;
        if (done || q * 256 <= P) {
          st.birth[i] = now;
          st.tone[i] = st.ptone[s];
          st.pq[i] = 0;
          st.psl[i] = 0;
          if (x < cx0) cx0 = x;
          if (x > cx1) cx1 = x;
          if (y < cy0) cy0 = y;
          if (y > cy1) cy1 = y;
        } else {
          if (x < rx0) rx0 = x;
          if (x > rx1) rx1 = x;
          if (y < ry0) ry0 = y;
          if (y > ry1) ry1 = y;
        }
      }
    st.sx0[s] = rx0;
    st.sy0[s] = ry0;
    st.sx1[s] = rx1;
    st.sy1[s] = ry1;
    if (cx1 >= 0) settleBox(st, cx0, cy0, cx1, cy1);
    if (done) {
      st.pa[s] = 0;
      if (rndInt(st, 256) < lerpK(TPROB, st.k4)) spawnTatter(st, s);
      else spawnChips(st, s);
    }
  }

  // tatters swing on their tops, and let go
  const hang = lerpK(HANG, st.k4);
  for (let j = 0; j < NT; j++) {
    if (!st.ta[j]) continue;
    if (st.ta[j] === 1) {
      st.tlife[j] -= 1 + (st.gust >> 5);
      if (st.tlife[j] > hang + 400) st.tlife[j] = hang + 400;
      // a pendulum, its length in LEDs setting how slowly it swings
      const len = st.tl[j] >> 8;
      const push = ((st.wind * 96) / (8 + len)) | 0;
      st.tav[j] += ((-st.tang[j] * 3) >> 8) - (st.tav[j] >> 5) + (push >> 4);
      st.tang[j] += st.tav[j];
      if (st.tang[j] > 9000) st.tang[j] = 9000;
      if (st.tang[j] < -9000) st.tang[j] = -9000;
      if (st.tlife[j] <= 0) {
        st.ta[j] = 2;
        st.tvx[j] = st.wind >> 2;
        st.tvy[j] = 0;
      }
    } else {
      st.tvy[j] += 6;
      st.tvy[j] -= st.tvy[j] >> 5;
      st.tvx[j] += ((st.wind >> 3) - st.tvx[j]) >> 4;
      st.tx[j] += st.tvx[j];
      st.ty[j] += st.tvy[j];
      st.tav[j] += (st.tvx[j] >> 2) - (st.tav[j] >> 6);
      st.tang[j] += st.tav[j];
      if (st.ty[j] > (H + 24) * 256 || st.tx[j] < -24 * 256 || st.tx[j] > (W + 24) * 256) st.ta[j] = 0;
    }
  }
  // chips tumble down
  for (let j = 0; j < NC; j++) {
    if (!st.ca[j]) continue;
    st.cvy[j] += 5;
    st.cvy[j] -= st.cvy[j] >> 4;
    st.cvx[j] += ((st.wind >> 2) - st.cvx[j]) >> 4;
    st.cx[j] += st.cvx[j];
    st.cy[j] += st.cvy[j];
    st.cph[j] = (st.cph[j] + st.cpv[j]) & 4095;
    if (st.cy[j] > (H + 4) * 256 || st.cx[j] < -1024 || st.cx[j] > (W + 4) * 256) st.ca[j] = 0;
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.gustT = 1500 + rndInt(st, 3000);
  st.bigT = 2400 + rndInt(st, 4800);
  st.wa = rndInt(st, 65536) << 4;
  st.wb = rndInt(st, 65536) << 4;
  for (let i = 0; i < N; i++) {
    st.birth[i] = -2 * L;
    st.tone[i] = rndInt(st, 256);
  }
  // a history: pieces bared over the last two and a half minutes, oldest first
  const s = lerpK(SIZE, st.k2 - 4096);
  const area = Math.max(1, (804 * ((((s * lerpK(RXF, st.k1)) >> 8) * ((s * lerpK(RYF, st.k1)) >> 8)) >> 8)) >> 16);
  let n = ((AREA * 3) / area) | 0;
  if (n > 900) n = 900;
  const span = (L * 3) >> 1;
  for (let k = 0; k < n; k++) {
    const c = oldestSpot(st, 2);
    if (c >= 0) lay(st, c, -1, -span + ((k * span) / n | 0), 0);
  }
  st.dx0 = 0;
  st.dy0 = 0;
  st.dx1 = W - 1;
  st.dy1 = H - 1;
  settle(st);
  st.ek4 = st.k4;
  for (let k = 0; k < PRESTEPS; k++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  setRate(st);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  if (st.ek4 !== st.k4) {
    st.ek4 = st.k4;
    settleBox(st, 0, 0, W - 1, H - 1);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const FB = new Uint8Array(N * 3);
const LF = new Int32Array(LW * LH); // the light through the leaves, 256 full
const LR = new Int32Array(LW); // one row of it
const XA = new Int32Array(W);
const XW = new Int32Array(W);
const YA = new Int32Array(H);
const YW = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const fx = x * 64 + 32 - 128;
  XA[x] = fx < 0 ? 0 : Math.min(LW - 2, fx >> 8);
  XW[x] = fx < 0 ? 0 : (fx >> 8) >= LW - 1 ? 256 : fx & 255;
}
for (let y = 0; y < H; y++) {
  const fy = y * 64 + 32 - 128;
  YA[y] = fy < 0 ? 0 : Math.min(LH - 2, fy >> 8);
  YW[y] = fy < 0 ? 0 : (fy >> 8) >= LH - 1 ? 256 : fy & 255;
}

function nzAt(x8, y8) {
  const x = x8 >> 8;
  const y = y8 >> 8;
  const fx = x8 & 255;
  const fy = y8 & 255;
  const a = NZ[(y & 127) * W + (x & 63)];
  const b = NZ[(y & 127) * W + ((x + 1) & 63)];
  const c = NZ[((y + 1) & 127) * W + (x & 63)];
  const d = NZ[((y + 1) & 127) * W + ((x + 1) & 63)];
  const t = a + (((b - a) * fx) >> 8);
  const u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  rebuildRamp(st, st.ramp);
  const RAMP = st.ramp;
  const now = st.now;
  // the light through the leaves, drifting with the wind
  for (let cy = 0; cy < LH; cy++)
    for (let cx = 0; cx < LW; cx++) {
      const n = nzAt(cx * 1024 + st.lx, cy * 1024 + st.ly);
      LF[cy * LW + cx] = 196 + (((n - 128) * 120) >> 8);
    }
  const B = st.birth;
  for (let y = 0; y < H; y++) {
    const ya = YA[y];
    const yw = YW[y];
    for (let cx = 0; cx < LW; cx++) {
      const a = LF[ya * LW + cx];
      LR[cx] = a + (((LF[(ya + 1) * LW + cx] - a) * yw) >> 8);
    }
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = i * 3;
      const t = TID[i];
      if (!t) {
        FB[o] = BGC[o];
        FB[o + 1] = BGC[o + 1];
        FB[o + 2] = BGC[o + 2];
        continue;
      }
      const age = now - B[i];
      const idx = age >= L ? 255 : (age * INVL) >> 16;
      const la = LR[XA[x]];
      const lf = la + (((LR[XA[x] + 1] - la) * XW[x]) >> 8);
      const tex = 256 - (((256 - FIB[i]) * (64 + (idx >> 1) + (idx >> 2))) >> 8);
      let m = (((st.mul[i] * tex) >> 8) * lf) >> 8;
      if (age < 24) m = (m * (96 + ((age * 160) / 24 | 0))) >> 8; // the curl's shadow
      let r = (RAMP[idx * 3] * m) >> 8;
      let g = (RAMP[idx * 3 + 1] * m) >> 8;
      let b = (RAMP[idx * 3 + 2] * m) >> 8;
      const q = st.pq[i];
      if (q) {
        const s = st.psl[i] & 127;
        const rim = st.psl[i] & 128;
        if (st.pa[s] === 1) {
          if (rim) {
            const k = 256 - ((st.pt[s] * 140) / st.pc[s] | 0);
            r = (r * k) >> 8;
            g = (g * k) >> 8;
            b = (b * k) >> 8;
          }
        } else if (st.pa[s] === 2) {
          const v = q * 256 - st.pP[s];
          if (v < st.pb[s]) {
            // the rolling lip: the pale underside, then the old bark's lit edge
            const h = ((v * 256) / st.pb[s]) | 0;
            const sh = (SH[i] * (200 + (h >> 2))) >> 8;
            if (h < 150) {
              r = (INNER[0] * sh) >> 8;
              g = (INNER[1] * sh) >> 8;
              b = (INNER[2] * sh) >> 8;
            } else {
              const c = st.pold[s] * 3;
              r = (RAMP[c] * sh * 3) >> 9;
              g = (RAMP[c + 1] * sh * 3) >> 9;
              b = (RAMP[c + 2] * sh * 3) >> 9;
            }
          } else if (rim) {
            r = (r * 116) >> 8;
            g = (g * 116) >> 8;
            b = (b * 116) >> 8;
          }
        }
      }
      if (t > 1) {
        // the trunks behind, hazed blue-grey, darker than the sky
        r = ((r * 150) >> 8) + 12;
        g = ((g * 150) >> 8) + 20;
        b = ((b * 150) >> 8) + 30;
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  for (let j = 0; j < NT; j++) if (st.ta[j]) tatter(st, j);
  for (let j = 0; j < NC; j++) if (st.ca[j]) chip(st, j);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}

// a rolled piece: a tube hanging from its top in three lengths that bend more toward the
// rolled end, lit from the left, tapering, its end pale; it throws a shadow on the bark first
function tatter(st, j) {
  const hanging = st.ta[j] === 1;
  const len = st.tl[j] / 3 | 0;
  let ax = st.tx[j];
  let ay = st.ty[j];
  let ang = st.tang[j];
  const bend = (st.tl[j] >> 8) * (j & 1 ? 70 : -70);
  const RAMP = st.ramp;
  const c = st.tcol[j] * 3;
  const or = (RAMP[c] + DEAD[0]) >> 1;
  const og = (RAMP[c + 1] + DEAD[1]) >> 1;
  const ob = (RAMP[c + 2] + DEAD[2]) >> 1;
  for (let k = 0; k < 3; k++) {
    const a = (ang >> 4) & 4095;
    const sx = SIN[a];
    const cy = SIN[(a + 1024) & 4095];
    const ex = ax + ((sx * len) >> 14);
    const ey = ay + ((cy * len) >> 14);
    const w = (st.tw[j] * (256 - k * 40)) >> 8;
    if (hanging) capsule(ax + 400, ay + 300, ex + 400, ey + 300, sx, cy, len, w, k === 2, -1, 0, 0, 0);
    capsule(ax, ay, ex, ey, sx, cy, len, w, k === 2, 1, or, og, ob);
    ax = ex;
    ay = ey;
    ang += bend;
  }
}

// one length of a tatter; mode -1 darkens the bark under it as a shadow
function capsule(ax, ay, ex, ey, sx, cy, len, w, end, mode, or, og, ob) {
  const x0 = Math.max(0, (Math.min(ax, ex) - w - 256) >> 8);
  const x1 = Math.min(W - 1, (Math.max(ax, ex) + w + 256) >> 8);
  const y0 = Math.max(0, (Math.min(ay, ey) - w - 256) >> 8);
  const y1 = Math.min(H - 1, (Math.max(ay, ey) + w + 256) >> 8);
  const w2 = (w * w) >> 8;
  if (w2 <= 0) return;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x * 256 + 128 - ax;
      const py = y * 256 + 128 - ay;
      const along = (px * sx + py * cy) >> 14;
      if (along < 0 || along > len) continue;
      const across = (px * cy - py * sx) >> 14;
      if (across >= w || across <= -w) continue;
      const a2 = (across * across) >> 8;
      if (a2 >= w2) continue;
      const o = (y * W + x) * 3;
      if (mode < 0) {
        FB[o] = (FB[o] * 150) >> 8;
        FB[o + 1] = (FB[o + 1] * 150) >> 8;
        FB[o + 2] = (FB[o + 2] * 150) >> 8;
        continue;
      }
      const f = 256 - ((a2 * 256) / w2 | 0); // 256 on the tube's middle line
      let k = 90 + ((f * 150) >> 8) + ((-across * 60) / w | 0);
      if (k < 40) k = 40;
      let r = or;
      let g = og;
      let b = ob;
      if (end && along > len - w) {
        r = INNER[0];
        g = INNER[1];
        b = INNER[2];
      }
      r = (r * k) >> 8;
      g = (g * k) >> 8;
      b = (b * k) >> 8;
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
}

// a chip, spread over four LEDs, flashing its pale side as it turns
function chip(st, j) {
  const x8 = st.cx[j] - 128;
  const y8 = st.cy[j] - 128;
  const x0 = x8 >> 8;
  const y0 = y8 >> 8;
  const fx = x8 & 255;
  const fy = y8 & 255;
  const side = (SIN[st.cph[j]] + 16384) >> 7; // 0..256
  const RAMP = st.ramp;
  const c = st.ccol[j] * 3;
  const dr = (RAMP[c] + DEAD[0]) >> 1;
  const dg = (RAMP[c + 1] + DEAD[1]) >> 1;
  const db = (RAMP[c + 2] + DEAD[2]) >> 1;
  const cr = dr + (((INNER[0] - dr) * side) >> 8);
  const cg = dg + (((INNER[1] - dg) * side) >> 8);
  const cb = db + (((INNER[2] - db) * side) >> 8);
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1);
    const yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const wgt = ((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8;
    const o = (yy * W + xx) * 3;
    FB[o] = FB[o] + (((cr - FB[o]) * wgt) >> 8);
    FB[o + 1] = FB[o + 1] + (((cg - FB[o + 1]) * wgt) >> 8);
    FB[o + 2] = FB[o + 2] + (((cb - FB[o + 2]) * wgt) >> 8);
  }
}
