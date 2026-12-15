// ===== Patternflow pattern =====
// Title:   Spawning Night
// Family:  spawning
// Idea:    Seen from the side at night underwater, coral heads along a dark reef floor let go of their egg bundles in bursts, and slow pink and orange clusters rise and speed up through black-blue water, sway, lean in a current that changes with height, and near the surface split into pale single cells that spread as a slick under a wavering moonlit line, while slanted shafts of moonlight sweep through the water.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: mass coral spawning on the Great Barrier Reef (first described by Harrison and others, 1984, year from memory); the buoyant-particle model and the drawing original, pattern round 349
// Round:   349
// ===============================
// @matrix 64x128
// @knobs Heads=3..8, Bundle=0..1, Current=-1..1, Moon=0..1
//
// Knob 1: Heads. How many coral heads stand on the reef floor, and so how many places a column can rise from: 3 at the opening and at the left end, 8 at the right. Domes and branching fans are mixed, and each head gets its own width and height from a hash of its place and the count. At 3 a dome is about 22 LED across and the columns stand apart with black water between them; at 8 the heads are 10 to 16 LED across and the columns lean into one another. Turning it lays the reef again at once and the bursts carry on from the heads that are left. More heads also shorten the wait between bursts, from 1.3 to 4.6 s at 3 down to 0.85 to 3 s at 8.
// Knob 2: Bundle. What a bundle is and how long it holds together. At 1, the opening, a bundle is a disc about 2.8 LED in radius drawn as three lobes, 40 to 48 of them leave a head in one burst, they climb to rows 11 to 20 (the surface line is row 4) and each comes apart into three cells. At 0 a bundle is a single disc about 1.6 LED in radius, 78 to 86 leave in a burst, they come apart at rows 61 to 70, about the middle of the panel, into one cell each, and the water above them fills with a fine mist. Between the ends a bundle past 1.95 LED in radius is drawn with two lobes and past 2.4 with three.
// Knob 3: Current. A sideways flow that is nothing at the floor and grows toward the surface, up to about 6.5 LED/s at the top at either end, and each particle takes 0.8 to 1.5 of that. At 0, the opening, the columns rise nearly straight, leaning a little each way on an 83 s tide of one tenth of the range. Toward 1 the flow runs right and the columns lean into slanted ribbons; toward -1 it runs left. Past half the range in either direction the water near the floor turns and runs the other way, so a column leaves a head leaning one way and bends back the other higher up, an S that deepens toward the ends.
// Knob 4: Moon. How much moonlight gets into the water, from none at 0 to a lit sheet at 1, on a square-root curve so the first turn counts. At 0 there are no shafts and the water is plain dark; the opening, 0.06, has one slanted band and a faint second one. As Moon rises the second band comes in, then a third, the bands widen from a half-width of 5 LED to 12, and a pale sheet grows from the surface down. The bands slant different ways and move sideways at 1.2, 0.9 and 1.6 LED/s, the second one the other way, so the light slides over the columns slowly, and a bundle inside a shaft is half as bright again or a little more.
//
// The picture. Black above the surface line, because anything dim but not zero shows tinted on the LEDs. The surface is a moon-silver line that wavers and carries a few glints, and below it the water is a deep blue that darkens toward the floor, with a faint haze lifting behind the reef. Bundles are salmon pink and coral orange in eight shades, the single cells are pale cream, and the coral heads are dark silhouettes edged in orange on their top and flanks. A head's edge and the soft halo over it swell while it lets go and flicker as it does.
//
// The spawning. A burst picks a head, lets its bundles go one after another over about 2.5 to 4.3 s (a third of them from the head next to it), then the reef waits, with the next head glowing up for the last two seconds. A lone bundle goes up every 1.7 to 4.7 s in between. A bundle starts at five eighths of its climbing speed and closes on it over about a second, 7 to 13 LED/s, bigger ones faster, with a wobble of its own, and the current and a slow turbulence of three sines (29, 43 and 61 s) push it sideways. The cells that come apart from it rise on to the surface and lie there as a slick for 1.8 to 4 s. Burst sizes, gaps, heads and every bundle's size, shade, wobble and drift are drawn at random, and the clocks have unrelated periods, so the picture does not come round again. Over 900 s at the opening settings 77 to 239 particles are alive, and at the heaviest settings the pool of 320 is full and further bundles and cells are left out until room is made. It opens full: 40 bundles already part way up and 14 cells under the surface.
//
// The device twin, spawning-night.h, draws the same frames. The model is integers: positions in 1/65536 LED, a fixed step of 1/60 s taken from the microseconds the frame brings (at most 8 a frame), a sine built from an integer series, and one 32-bit hash with the same constants on both sides. Every random number is one 32-bit draw, 3 for a bundle (a fourth for a seeded one), 1 for a split, 2 to start a burst, 1 for the gap before the next bundle and 1 for a lone bundle, in the same order, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const STEP_US = 16666; // 60 model steps a second
const MAXSTEP = 8;
const MAXP = 320;
const MAXH = 8;
const SURFY = 4;
const REST = 34; // the glow of a head at rest, of 255
const RY0 = 96;
const RH = 32;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a 32-bit integer hash
const mix = (v) => {
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0;
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0;
  return (v ^ (v >>> 16)) >>> 0;
};

// sine in Q14, 1024 steps a turn, from an integer series
const ONE = 16777216;
const mulq = (a, b) => Math.floor((a * b) / ONE);
const SIN = new Int32Array(1024);
{
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353589) / 256);
    const x2 = mulq(x, x);
    let t = ONE;
    t = ONE - Math.floor(mulq(x2, t) / 110);
    t = ONE - Math.floor(mulq(x2, t) / 72);
    t = ONE - Math.floor(mulq(x2, t) / 42);
    t = ONE - Math.floor(mulq(x2, t) / 20);
    t = ONE - Math.floor(mulq(x2, t) / 6);
    const v = (mulq(x, t) + 512) >> 10;
    SIN[i] = v;
    SIN[512 - i] = v;
    SIN[512 + (i % 512)] = -v;
    SIN[(1024 - i) & 1023] = -v;
  }
  SIN[0] = 0;
  SIN[512] = 0;
}

// a soft disc seen by squared distance: 64 steps from the centre to the edge, flat in the middle and fading to nothing
const PROF = new Uint8Array(65);
// a broad bell for the moonlight shafts, 64 steps across the half width
const PROFB = new Int32Array(65);
{
  for (let i = 0; i < 64; i++) {
    const u = i * 4;
    let t = u < 40 ? 0 : (((u - 40) * 256) / 216) | 0;
    t = t > 256 ? 256 : t;
    const s = (t * t * (768 - 2 * t)) >> 16;
    PROF[i] = 255 - ((s * 255) >> 8);
    const tb = i * 4;
    PROFB[i] = 256 - ((tb * tb * (768 - 2 * tb)) >> 16);
  }
  PROF[63] = 0;
  PROF[64] = 0;
  PROFB[64] = 0;
}

// the surface line: 16 steps of 1/8 LED from its centre; the glow under it: 40 steps of 1/4 LED
const LINEP = new Int32Array(16);
const GLO = new Int32Array(40);
for (let i = 0; i < 16; i++) {
  const t = i * 16;
  LINEP[i] = 256 - ((t * t * (768 - 2 * t)) >> 16);
}
for (let j = 0; j < 40; j++) GLO[j] = (((40 - j) * (40 - j) * 96) / 1600) | 0;

// water colour by row: pale and blue-green at the top, abyssal at the floor
const WATER = new Uint8Array(H * 3);
{
  const A = [
    [0, 12, 38, 74],
    [40, 9, 27, 56],
    [80, 6, 17, 38],
    [96, 5, 12, 27],
    [112, 12, 30, 50],
    [127, 6, 14, 26],
  ];
  for (let y = 0; y < H; y++) {
    let k = 0;
    while (k < 4 && y >= A[k + 1][0]) k++;
    const y0 = A[k][0], y1 = A[k + 1][0];
    for (let c = 0; c < 3; c++) {
      const a = A[k][c + 1], b = A[k + 1][c + 1];
      WATER[y * 3 + c] = a + (((b - a) * (y - y0)) / (y1 - y0) | 0);
    }
  }
}

// how far moonlight reaches by row, and the squares of it for the sheet; how bright a bundle looks by depth
const DF = new Int32Array(H);
const DFS = new Int32Array(H);
const DK = new Int32Array(H);
// the current by height: a surface flow that grows toward the top and a return flow below
const UPT = new Int32Array(H);
const LOT = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const q = y <= 6 ? 256 : 256 - (((y - 6) * 256) / 121 | 0);
  DF[y] = 12 + ((q * q * 244) >> 16);
  DFS[y] = (DF[y] * DF[y]) >> 8;
  DK[y] = 170 + ((86 * (127 - y)) >> 7);
  const h2 = ((127 - y) * 256 / 127) | 0;
  UPT[y] = (h2 * 102 + ((h2 * h2) >> 8) * 154) >> 8;
  LOT[y] = ((256 - h2) * (256 - h2)) >> 8;
}

// salmon pink to coral orange, eight shades
const BCOL = new Uint8Array(24);
{
  const A = [255, 92, 134];
  const B = [255, 130, 50];
  for (let s = 0; s < 8; s++)
    for (let c = 0; c < 3; c++) BCOL[s * 3 + c] = ((A[c] * (7 - s) + B[c] * s) / 7) | 0;
}

// the flicker of a coral head that is letting go, 140 to 255
const FK = new Int32Array(1024);
for (let i = 0; i < 1024; i++) FK[i] = 198 + ((SIN[(i * 3) & 1023] * 40) >> 14) + ((SIN[(i * 8 + 99) & 1023] * 18) >> 14);

// the moon knob on a square-root curve in 64 steps
const MOON = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= i * 1024) r++;
  MOON[i] = r;
}

// kinds of head: 0 a dome, 1 a branching fan, by head count and place
const TYP = [
  [0, 1, 0],
  [1, 0, 0, 1],
  [0, 1, 0, 1, 0],
  [1, 0, 1, 0, 0, 1],
  [0, 1, 0, 0, 1, 0, 1],
  [1, 0, 0, 1, 0, 1, 0, 0],
];

function newState() {
  const st = {
    ready: false, acc: 0,
    n: 0, b256: 256, k3q: 0, m: 64,
    hx: new Int32Array(MAXH), hw: new Int32Array(MAXH), hyt: new Int32Array(MAXH), hg: new Int32Array(MAXH), hge: new Int32Array(MAXH),
    reef: new Uint8Array(W * RH), rid: new Uint8Array(W * RH), rim: new Uint8Array(W * RH),
    pk: new Uint8Array(MAXP), px: new Int32Array(MAXP), py: new Int32Array(MAXP), pvx: new Int32Array(MAXP), pvy: new Int32Array(MAXP),
    pvt: new Int32Array(MAXP), ph: new Uint16Array(MAXP), pwr: new Uint16Array(MAXP), pam: new Uint16Array(MAXP), pr: new Uint16Array(MAXP),
    pc: new Uint8Array(MAXP), pd: new Uint8Array(MAXP), pa: new Int16Array(MAXP), ps: new Int32Array(MAXP),
    fr: new Int16Array(MAXP), nfree: MAXP,
    evT: 0, nextHead: 0, burstLeft: 0, burstHead: 0, relH: 0, relT: 0, gapMax: 2, strT: 0,
    CU: new Int32Array(H), TB: new Int32Array(H), sheet: new Int32Array(H),
    bpos0: new Int32Array(3), bsl: new Int32Array(3), bamp: new Int32Array(3), binv: new Int32Array(3), bhw: new Int32Array(3),
    tA: 0x1234abcd, tB: 0x7a3c19e5, tC: 0x2f6d0b71, cT: 0x51ee8a03, bM0: 0x13579bdf, bM1: 0xc0ffee11, bM2: 0x6a09e667, bS: 0x3c6ef372,
    wA: 0x510e527f, wB: 0x9b05688c, gA: 0x1f83d9ab, fA: 0x5be0cd19,
    fb: new Uint8Array(W * H * 3), lt: new Int32Array(W), ws: new Int32Array(W),
  };
  for (let i = 0; i < MAXP; i++) st.fr[i] = MAXP - 1 - i;
  return st;
}

function allocSlot(st) {
  return st.nfree > 0 ? st.fr[--st.nfree] : -1;
}
function freeSlot(st, i) {
  st.pk[i] = 0;
  st.fr[st.nfree++] = i;
}

// ---- the reef --------------------------------------------------------------------------------

function putReef(st, x, y, c, h) {
  const i = (y - RY0) * W + x;
  if (c > st.reef[i]) {
    st.reef[i] = c;
    st.rid[i] = h;
  }
}

// half an ellipse standing on row yb, half axes a and b in LED
function ellipse(st, h, xc, yb, a, b) {
  const A2 = 4 * a * a, B2 = 4 * b * b;
  for (let y = Math.max(RY0, yb - b - 1); y < H; y++) {
    const dy = 2 * y + 1 - 2 * yb;
    const ty = ((dy * dy * 256) / B2) | 0;
    if (ty >= 256) continue;
    for (let x = Math.max(0, xc - a - 1); x <= Math.min(W - 1, xc + a + 1); x++) {
      const dx = 2 * x + 1 - 2 * xc;
      const e = (((dx * dx * 256) / A2) | 0) + ty;
      let c = (256 - e) * 4;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      putReef(st, x, y, c, h);
    }
  }
}

// a rounded stroke between two points in half LED, its radius going from r0 to r1
function capsule(st, h, ax, ay, bx, by, r0, r1) {
  const vx = bx - ax, vy = by - ay;
  const L2 = vx * vx + vy * vy || 1;
  const pad = Math.max(r0, r1) + 2;
  const xa = clampi((Math.min(ax, bx) - pad) >> 1, 0, W - 1), xb = clampi((Math.max(ax, bx) + pad) >> 1, 0, W - 1);
  const ya = clampi((Math.min(ay, by) - pad) >> 1, RY0, H - 1), yb = clampi((Math.max(ay, by) + pad) >> 1, RY0, H - 1);
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const qx = 2 * x + 1, qy = 2 * y + 1;
      let t = (((qx - ax) * vx + (qy - ay) * vy) * 256 / L2) | 0;
      t = t < 0 ? 0 : t > 256 ? 256 : t;
      const dx = qx - (ax + ((vx * t) >> 8)), dy = qy - (ay + ((vy * t) >> 8));
      const R = r0 + (((r1 - r0) * t) >> 8);
      const e = (((dx * dx + dy * dy) * 256) / (R * R)) | 0;
      let c = (256 - e) * 3;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      putReef(st, x, y, c, h);
    }
}

function layReef(st, n) {
  st.n = n;
  st.burstHead %= n;
  st.relH %= n;
  st.nextHead %= n;
  for (let h = 0; h < n; h++) if (st.hg[h] < REST) st.hg[h] = REST;
  st.reef.fill(0);
  st.rid.fill(255);
  for (let x = 0; x < W; x++) {
    const ft = 124 + ((SIN[(x * 19 + 77) & 1023] * 3) >> 15);
    for (let y = ft; y < H; y++) putReef(st, x, y, 255, 255);
  }
  const sw = (64 / n) | 0;
  for (let h = 0; h < n; h++) {
    const hh = mix(h * 131 + n * 7919 + 12345);
    const x0 = (((2 * h + 1) * 64) / (2 * n)) | 0;
    const jit = ((hh >>> 8) % 7) - 3;
    const fan = TYP[n - 3][h] === 1;
    let hw = ((sw * 5) >> 3) + (hh & 3);
    hw = hw < 4 ? 4 : hw > 11 ? 11 : hw;
    const hgt = (fan ? 16 : 10) + ((hh >>> 4) % 7);
    const xc = clampi(x0 + jit, hw + 1, 62 - hw);
    st.hx[h] = xc;
    st.hw[h] = hw;
    st.hyt[h] = H - hgt;
    if (!fan) {
      ellipse(st, h, xc, H, hw, hgt);
      if ((hh >>> 12) & 1) {
        const s = (hh >>> 13) & 1 ? 1 : -1;
        ellipse(st, h, clampi(xc + s * ((hw * 4) >> 2), 2, 61), H, (hw * 6) >> 3, (hgt * 2) / 3 | 0);
      }
    } else {
      ellipse(st, h, xc, H, (hw * 3) >> 2, 5);
      for (let k = 0; k < 5; k++) {
        const o = k - 2;
        const ao = o < 0 ? -o : o;
        const tx = 2 * xc + o * ((hw * 6) / 5 | 0) * 1;
        const th = hgt - ao * 2 + ((hh >>> (3 * k)) & 1);
        const ty = 2 * (H - th);
        const mx = (2 * xc + tx) >> 1, my = (2 * (H - 2) + ty) >> 1;
        const wig = (((hh >>> (5 + 3 * k)) & 3) - 1) * 2;
        capsule(st, h, 2 * xc, 2 * (H - 2), mx + wig + o, my, 4, 3);
        capsule(st, h, mx + wig + o, my, tx, ty, 3, 3);
      }
    }
  }
  // light from above: the top edges and the flanks of every head
  for (let y = RY0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y - RY0) * W + x;
      const c = st.reef[i];
      if (!c) {
        st.rim[i] = 0;
        continue;
      }
      const up = y - 2 >= RY0 ? st.reef[i - 2 * W] : 0;
      const up1 = y - 1 >= RY0 ? st.reef[i - W] : 0;
      const lf = x >= 2 ? st.reef[i - 2] : 0;
      const rt = x < W - 2 ? st.reef[i + 2] : 0;
      let r = (c * (255 - (up > up1 ? up : up1))) >> 8;
      const side = (c * (255 - (lf < rt ? lf : rt))) >> 9;
      r = r > side ? r : side;
      st.rim[i] = r;
    }
}

// ---- the water -------------------------------------------------------------------------------

// where the current and the turbulence take each row, and how the moon lies this frame
function tables(st) {
  const tide = (SIN[st.cT >>> 22] * 26) >> 14;
  let k3 = st.k3q + tide;
  k3 = k3 < -256 ? -256 : k3 > 256 ? 256 : k3;
  const ak = k3 < 0 ? -k3 : k3;
  const rv = ak <= 128 ? 0 : (ak - 128) * 2;
  const p1 = st.tA >>> 22, p2 = st.tB >>> 22, p3 = st.tC >>> 22;
  for (let y = 0; y < H; y++) {
    const prof = UPT[y] - ((((rv * LOT[y]) >> 8) * 205) >> 8);
    st.CU[y] = (k3 * prof * 7100) >> 16;
    const s = SIN[(y * 5 + p1) & 1023] * 3 + SIN[(y * 11 + 300 - p2) & 1023] * 2;
    st.TB[y] = ((s * 2200) >> 16) + ((SIN[(y * 23 + p3) & 1023] * 700) >> 14);
  }
  const m = st.m;
  const sq = (m * m) >> 8;
  for (let y = 0; y < H; y++) st.sheet[y] = (sq * DFS[y]) >> 10;
  // three slanted bands: a band comes in as the moon grows, and they widen
  const slm = (SIN[st.bS >>> 22] * 40) >> 14;
  const base = [(st.bM0 >>> 17), (32767 - (st.bM1 >>> 17)), (st.bM2 >>> 17)];
  const sl = [100 + slm, -70 - slm, 46 + (slm >> 1)];
  const amp = [m, clampi((m - 60) * 2, 0, m), clampi((m - 130) * 2, 0, m)];
  const hwl = [3 + ((m * 9) >> 8), 4 + ((m * 9) >> 8), 3 + ((m * 8) >> 8)];
  for (let b = 0; b < 3; b++) {
    st.bpos0[b] = base[b];
    st.bsl[b] = sl[b];
    st.bamp[b] = amp[b];
    st.bhw[b] = hwl[b] * 256;
    st.binv[b] = ((64 << 16) / (hwl[b] * 256)) | 0;
  }
}

// how much moonlight reaches a point (x in Q8 LED), 0..255
function lightAt(st, xq, y) {
  let L = st.sheet[y];
  for (let b = 0; b < 3; b++) {
    const amp = st.bamp[b];
    if (amp === 0) continue;
    const pw = ((st.bpos0[b] + st.bsl[b] * y + 8192) & 32767) - 8192;
    let d = xq - pw;
    d = d < 0 ? -d : d;
    const idx = (d * st.binv[b]) >> 16;
    if (idx < 64) L += (PROFB[idx] * ((amp * DF[y]) >> 8)) >> 8;
  }
  return L > 255 ? 255 : L;
}

// ---- the particles ---------------------------------------------------------------------------

// a bundle leaves the head h: from the dome, in a pulse, or (seeded) already part way up
function spawn(st, h, seeded) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  const ry = seeded ? rnd32() : 0;
  const i = allocSlot(st);
  if (i < 0) return;
  const r8 = 380 + ((st.b256 * 300) >> 8) + (((r2 & 255) * 70) >> 8);
  const vt = 7500 + ((((r2 >>> 8) & 255) * 3600) >> 8) + (r8 - 380) * 7;
  const srow = SURFY + 7 + (((256 - st.b256) * 50) >> 8) + (((r3 & 255) * 10) >> 8);
  st.pk[i] = 1;
  st.px[i] = (st.hx[h] << 16) + ((((r1 & 0xffff) - 32768) * st.hw[h] * 45) >> 5);
  st.pc[i] = (r1 >>> 16) & 7;
  st.pd[i] = 100 + ((r1 >>> 28) * 6);
  st.pr[i] = r8;
  st.pvt[i] = vt;
  st.ps[i] = srow << 16;
  st.ph[i] = (r3 >>> 8) & 0xffff;
  st.pwr[i] = 350 + ((r3 >>> 24) & 7) * 50;
  st.pam[i] = 110 + (r3 >>> 27) * 8;
  if (seeded) {
    let row = 20 + (((ry & 0xffff) * 84) >> 16);
    if (row < srow + 2) row = srow + 2;
    st.py[i] = (row << 16) + (((ry >>> 16) & 255) << 8);
    st.pvy[i] = -vt;
    st.pvx[i] = ((st.CU[row] + st.TB[row]) * st.pd[i]) >> 7;
    st.pa[i] = 99;
  } else {
    st.py[i] = (st.hyt[h] + 2 + ((r2 >>> 16) & 3)) << 16;
    st.pvy[i] = -((vt * 5) >> 3);
    st.pvx[i] = (((r1 >>> 20) & 255) - 128) * 8;
    st.pa[i] = 0;
  }
}

// a bundle comes apart into pale single cells
function split(st, i) {
  const r = rnd32();
  const nc = 1 + ((((st.pr[i] - 380) * 3) / 370) | 0);
  const x0 = st.px[i], y0 = st.py[i], vx0 = st.pvx[i], vy0 = st.pvy[i] >> 1;
  let hs = r;
  for (let c = 0; c < nc; c++) {
    hs = mix((hs + 0x9e3779b9) >>> 0);
    const j = c === 0 ? i : allocSlot(st);
    if (j < 0) break;
    st.pk[j] = 2;
    st.px[j] = x0 + ((hs & 255) - 128) * 600;
    st.py[j] = y0 + (((hs >>> 8) & 255) - 128) * 500;
    st.pvx[j] = vx0 + (((hs >>> 16) & 255) - 128) * 30;
    st.pvy[j] = vy0;
    st.pvt[j] = 4369 + ((hs >>> 24) & 15) * 140;
    st.pr[j] = 330 + ((hs >>> 28) & 7) * 12;
    st.pam[j] = 30 + ((hs >>> 4) & 63);
    st.pwr[j] = 300 + ((hs >>> 10) & 7) * 60;
    st.ph[j] = (hs >>> 3) & 0xffff;
    st.pc[j] = (hs >>> 20) & 3;
    st.pd[j] = 100 + (((hs >>> 22) & 15) * 6);
    st.pa[j] = 0;
    st.ps[j] = 0;
  }
}

function startBurst(st) {
  const r1 = rnd32(), r2 = rnd32();
  const n = st.n;
  const base = 44 + (((256 - st.b256) * 38) >> 8);
  const B = base + ((r1 & 0xffff) % 9) - 4;
  const D = 150 + ((r1 >>> 16) % 110);
  st.burstHead = st.nextHead;
  st.relH = st.burstHead;
  st.burstLeft = B;
  st.gapMax = Math.max(2, ((2 * D) / B) | 0);
  st.relT = 0;
  st.evT = (((80 + (((r2 & 0xffff) * 200) >> 16)) * 9) / (n + 6)) | 0;
  st.nextHead = n > 1 ? (st.burstHead + 1 + ((r2 >>> 16) % (n - 1))) % n : 0;
  st.hg[st.burstHead] = 255;
}

function begin(st) {
  tables(st);
  layReef(st, st.n);
  for (let h = 0; h < st.n; h++) st.hg[h] = REST;
  for (let i = 0; i < 40; i++) {
    const r = rnd32();
    spawn(st, ((r & 0xffff) * st.n) >> 16, true);
  }
  // a few cells already lying under the surface
  for (let i = 0; i < 14; i++) {
    const r = rnd32(), r2 = rnd32();
    const j = allocSlot(st);
    if (j < 0) break;
    st.pk[j] = 3;
    st.px[j] = (r & 0xffff) * 64;
    st.py[j] = (SURFY + 3 + ((r >>> 16) & 7)) << 16;
    st.pvx[j] = (((r2 >>> 8) & 255) - 128) * 20;
    st.pvy[j] = 0;
    st.pvt[j] = 0;
    st.pr[j] = 330 + ((r2 >>> 4) & 7) * 12;
    st.pam[j] = 30 + (r2 & 63);
    st.pwr[j] = 300 + ((r2 >>> 20) & 7) * 60;
    st.ph[j] = (r2 >>> 3) & 0xffff;
    st.pc[j] = (r2 >>> 28) & 3;
    st.pd[j] = 128;
    st.pa[j] = 0;
    st.ps[j] = 80 + ((r2 >>> 12) & 127);
  }
  const r = rnd32();
  st.nextHead = ((r & 0xffff) * st.n) >> 16;
  st.evT = 6;
  st.strT = 60 + ((r >>> 16) % 100);
  st.ready = true;
}

function step(st) {
  const n = st.n;
  // a burst lets go of its bundles one after another
  if (st.burstLeft > 0) {
    st.relT--;
    if (st.relT <= 0) {
      spawn(st, st.relH, false);
      st.burstLeft--;
      st.hg[st.relH] = Math.min(255, st.hg[st.relH] + 40);
      const g = rnd32();
      st.relT = 1 + (((g >>> 16) * st.gapMax) >> 16);
      st.relH = (g & 7) < 3 ? (st.burstHead + 1) % n : st.burstHead;
    }
  } else {
    st.evT--;
    if (st.evT <= 0) startBurst(st);
    else if (st.evT < 120) {
      const v = REST + (((120 - st.evT) * 5) >> 3);
      if (st.hg[st.nextHead] < v) st.hg[st.nextHead] = v;
    }
  }
  // now and then one bundle lets go alone
  st.strT--;
  if (st.strT <= 0) {
    const g = rnd32();
    const h = ((g & 0xffff) * n) >> 16;
    spawn(st, h, false);
    st.hg[h] = Math.min(255, st.hg[h] + 80);
    st.strT = 100 + (((g >>> 16) * 180) >> 16);
  }
  for (let h = 0; h < n; h++) if (st.hg[h] > REST) st.hg[h] -= 2;

  const CU = st.CU, TB = st.TB;
  for (let i = 0; i < MAXP; i++) {
    const k = st.pk[i];
    if (k === 0) continue;
    st.ph[i] = (st.ph[i] + st.pwr[i]) & 0xffff;
    if (k === 1) {
      st.pvy[i] += (-st.pvt[i] - st.pvy[i]) >> 6;
      const iy = clampi(st.py[i] >> 16, 0, H - 1);
      st.pvx[i] += (((CU[iy] + TB[iy]) * st.pd[i] >> 7) - st.pvx[i]) >> 5;
      st.px[i] += st.pvx[i];
      st.py[i] += st.pvy[i];
      if (st.pa[i] < 30000) st.pa[i]++;
      if (st.px[i] < -(8 << 16) || st.px[i] > 72 << 16) freeSlot(st, i);
      else if (st.py[i] <= st.ps[i]) split(st, i);
    } else if (k === 2) {
      st.pvy[i] += (-st.pvt[i] - st.pvy[i]) >> 5;
      const iy = clampi(st.py[i] >> 16, 0, H - 1);
      st.pvx[i] += (((CU[iy] + TB[iy]) * st.pd[i] >> 7) - st.pvx[i]) >> 6;
      st.px[i] += st.pvx[i];
      st.py[i] += st.pvy[i];
      if (st.px[i] < -(8 << 16) || st.px[i] > 72 << 16) freeSlot(st, i);
      else if (st.py[i] <= (SURFY + 3) << 16) {
        st.pk[i] = 3;
        st.py[i] = (SURFY + 3 + ((st.ph[i] >> 4) & 7)) << 16;
        st.pvy[i] = 0;
        st.pvx[i] += (((st.ph[i] >> 2) & 255) - 128) * 24;
        st.ps[i] = 110 + ((st.ph[i] >> 3) & 127);
      }
    } else {
      const iy = SURFY + 4;
      st.pvx[i] += (CU[iy] + TB[iy] - st.pvx[i]) >> 7;
      st.px[i] += st.pvx[i];
      st.ps[i]--;
      if (st.ps[i] <= 0 || st.px[i] < -(8 << 16) || st.px[i] > 72 << 16) freeSlot(st, i);
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 1, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 3 ? 3 : n > 8 ? 8 : n;
  const b = kv[1] < 0 ? 0 : kv[1] > 1 ? 1 : kv[1];
  st.b256 = Math.floor(b * 256 + 0.5);
  const c = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  st.k3q = Math.floor(c * 256 + 0.5);
  const mn = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.m = MOON[Math.floor(mn * 64 + 0.5)];
  if (!st.ready) {
    st.n = n;
    begin(st);
  } else if (n !== st.n) layReef(st, n);

  const us = Math.round(dt * 1e6);
  st.tA = (st.tA + Math.imul(us, 100)) >>> 0;
  st.tB = (st.tB + Math.imul(us, 70)) >>> 0;
  st.tC = (st.tC + Math.imul(us, 148)) >>> 0;
  st.cT = (st.cT + Math.imul(us, 52)) >>> 0;
  st.bM0 = (st.bM0 + Math.imul(us, 40)) >>> 0;
  st.bM1 = (st.bM1 + Math.imul(us, 29)) >>> 0;
  st.bM2 = (st.bM2 + Math.imul(us, 53)) >>> 0;
  st.bS = (st.bS + Math.imul(us, 116)) >>> 0;
  st.wA = (st.wA + Math.imul(us, 1385)) >>> 0;
  st.wB = (st.wB - Math.imul(us, 810)) >>> 0;
  st.gA = (st.gA + Math.imul(us, 477)) >>> 0;
  st.fA = (st.fA + Math.imul(us, 1201)) >>> 0;
  tables(st);

  st.acc += us;
  let steps = 0;
  while (st.acc >= STEP_US && steps < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    steps++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
}

// ---- the picture -----------------------------------------------------------------------------

const SHC = [150, 185, 215];
const LC = [205, 224, 244];
const SKY = [0, 0, 0];
const RIMC = [255, 125, 85];
const CREAM = [255, 238, 208];
const CORE = [255, 232, 204];

// light added round a point, screened over what is there: a soft disc of radius r8 (Q8 LED), body colour col at strength K of 256, a hotter core at strength KC; sx stretches it sideways
function blob(fb, cx8, cy8, r8, col0, col1, col2, K, KC, sx, soft) {
  const r2 = r8 * r8;
  const inv = ((64 << 24) / r2) | 0;
  const xr = r8 << sx;
  const xa = clampi((cx8 - xr) >> 8, 0, W - 1), xb = clampi((cx8 + xr) >> 8, 0, W - 1);
  const ya = clampi((cy8 - r8) >> 8, 0, H - 1), yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 256 + 128 - cy8;
    const dy2 = dy * dy;
    for (let x = xa; x <= xb; x++) {
      const dx = (x * 256 + 128 - cx8) >> sx;
      const d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      const idx = (d2 * inv) >> 24;
      let a = (PROF[idx] * K) >> 8;
      if (soft) a = (((64 - idx) * (64 - idx) * (64 - idx)) >> 6) * K >> 12;
      const ci = idx * 3;
      const c = ci < 64 ? (PROF[ci] * KC) >> 8 : 0;
      const p = (y * W + x) * 3;
      let r = (col0 * a + CORE[0] * c) >> 8;
      let g = (col1 * a + CORE[1] * c) >> 8;
      let b = (col2 * a + CORE[2] * c) >> 8;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      fb[p] += (r * (255 - fb[p])) >> 8;
      fb[p + 1] += (g * (255 - fb[p + 1])) >> 8;
      fb[p + 2] += (b * (255 - fb[p + 2])) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb, lt = st.lt, ws = st.ws;
  const m = st.m;

  // the surface, a wavering line
  const pa = st.wA >>> 22, pb = st.wB >>> 22;
  for (let x = 0; x < W; x++)
    ws[x] = SURFY * 256 + 128 + ((SIN[(x * 14 + pa) & 1023] * 300) >> 14) + ((SIN[(x * 31 + 1024 - pb + 200) & 1023] * 160) >> 14) + ((SIN[(x * 57 + pa * 3) & 1023] * 70) >> 14);

  // the water: a colour a row, lit where the moonlight bands and the sheet fall
  for (let y = 0; y < H; y++) {
    lt.fill(0);
    for (let b = 0; b < 3; b++) {
      const amp = st.bamp[b];
      if (amp === 0) continue;
      const a2 = (amp * DF[y]) >> 8;
      const pw = ((st.bpos0[b] + st.bsl[b] * y + 8192) & 32767) - 8192;
      const hw = st.bhw[b];
      const xa = Math.max(0, (pw - hw) >> 8), xb = Math.min(W - 1, (pw + hw) >> 8);
      const iv = st.binv[b];
      for (let x = xa; x <= xb; x++) {
        let d = x * 256 + 128 - pw;
        d = d < 0 ? -d : d;
        const idx = (d * iv) >> 16;
        if (idx < 64) lt[x] += (PROFB[idx] * a2) >> 8;
      }
    }
    const wr = WATER[y * 3], wg = WATER[y * 3 + 1], wb = WATER[y * 3 + 2];
    const sh = st.sheet[y];
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      let L = lt[x] + sh;
      L = L > 255 ? 255 : L;
      fb[p] = wr + ((SHC[0] * L) >> 9);
      fb[p + 1] = wg + ((SHC[1] * L) >> 9);
      fb[p + 2] = wb + ((SHC[2] * L) >> 9);
    }
  }

  // the surface line and the glow under it, dark air above it
  const lineI = 110 + ((m * 130) >> 8);
  const glowI = 60 + ((m * 150) >> 8);
  for (let y = 0; y < 16; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      const d = y * 256 + 128 - ws[x];
      let r = fb[p], g = fb[p + 1], b = fb[p + 2];
      if (d < 0) {
        const sm = d < -384 ? 256 : (-d * 171) >> 8;
        r += ((SKY[0] - r) * sm) >> 8;
        g += ((SKY[1] - g) * sm) >> 8;
        b += ((SKY[2] - b) * sm) >> 8;
      }
      let ci = d - 128;
      ci = (ci < 0 ? -ci : ci) >> 5;
      let L = ci < 16 ? (LINEP[ci] * lineI) >> 8 : 0;
      if (d >= 0) {
        const gj = d >> 6;
        if (gj < 40) L += (GLO[gj] * glowI) >> 8;
      }
      r += (LC[0] * L) >> 8;
      g += (LC[1] * L) >> 8;
      b += (LC[2] * L) >> 8;
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }

  // moon glints along the surface
  const ng = 2 + ((m * 6) >> 8);
  const ORD = [3, 0, 5, 2, 7, 4, 1, 6];
  for (let q = 0; q < ng; q++) {
    const i = ORD[q];
    const ph = (Math.imul(st.gA, 3 + i) + Math.imul(i, 0x2468ace1)) >>> 0;
    const xg = 4 + 8 * i + ((SIN[(ph >>> 22) & 1023] * 6) >> 14);
    const bp = (Math.imul(st.gA, 5 + 2 * i) + Math.imul(i, 0x3b9aca07)) >>> 0;
    let bl = SIN[(bp >>> 22) & 1023];
    bl = bl < 0 ? 0 : bl;
    const K = (((bl * bl) >> 14) * (70 + ((m * 150) >> 8))) >> 14;
    if (K > 4) blob(fb, xg * 256 + 128, ws[clampi(xg, 0, W - 1)] + 128, 560, 235, 245, 255, K, 0, 1, 0);
  }

  // the reef: dark shapes on the floor, edged by the light of the heads that are letting go
  const fl = st.fA >>> 22;
  for (let h = 0; h < st.n; h++) st.hge[h] = (st.hg[h] * FK[(fl + h * 173) & 1023]) >> 8;
  for (let h = 0; h < st.n; h++) {
    const K = (st.hge[h] * 90) >> 8;
    if (K > 3) blob(fb, st.hx[h] * 256 + 128, st.hyt[h] * 256, 2560, RIMC[0], RIMC[1], RIMC[2], K, 0, 0, 1);
  }
  for (let y = RY0; y < H; y++) {
    let p = (y * W) * 3;
    let ri = (y - RY0) * W;
    for (let x = 0; x < W; x++, p += 3, ri++) {
      const c = st.reef[ri];
      if (c === 0) continue;
      let r = fb[p] + (((4 - fb[p]) * c) >> 8);
      let g = fb[p + 1] + (((3 - fb[p + 1]) * c) >> 8);
      let b = fb[p + 2] + (((8 - fb[p + 2]) * c) >> 8);
      const id = st.rid[ri];
      if (id < MAXH) {
        const e = (st.rim[ri] * st.hge[id]) >> 8;
        r += (RIMC[0] * e) >> 8;
        g += (RIMC[1] * e) >> 8;
        b += (RIMC[2] * e) >> 8;
      }
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }

  // the cells, then the bundles
  for (let i = 0; i < MAXP; i++) {
    const k = st.pk[i];
    if (k < 2) continue;
    const wob = (SIN[st.ph[i] >> 6] * st.pam[i]) >> 14;
    const cx8 = (st.px[i] >> 8) + wob;
    const cy8 = st.py[i] >> 8;
    const y = clampi(cy8 >> 8, 0, H - 1);
    let K = 170;
    if (k === 3) {
      const t = st.ps[i];
      K = t < 90 ? (K * t * 728) >> 16 : K;
    } else if (st.pa[i] < 21) K = (K * st.pa[i] * 12) >> 8;
    const L = lightAt(st, cx8, y);
    K = (K * (DK[y] + (L >> 1))) >> 8;
    const rr = st.pc[i] * 10;
    blob(fb, cx8, cy8, st.pr[i], CREAM[0], CREAM[1] - rr, CREAM[2] - rr, K, 0, 0, 0);
  }
  for (let i = 0; i < MAXP; i++) {
    if (st.pk[i] !== 1) continue;
    const wob = (SIN[st.ph[i] >> 6] * st.pam[i]) >> 14;
    const cx8 = (st.px[i] >> 8) + wob;
    const cy8 = st.py[i] >> 8;
    const y = clampi(cy8 >> 8, 0, H - 1);
    const L = lightAt(st, cx8, y);
    let K = (DK[y] * (210 + ((L * 110) >> 8))) >> 8;
    if (st.pa[i] < 21) K = (K * st.pa[i] * 12) >> 8;
    const r8 = st.pr[i];
    const sd = st.pc[i];
    const lobes = r8 > 620 ? 3 : r8 > 500 ? 2 : 1;
    if (lobes === 1) {
      const s = sd * 3;
      blob(fb, cx8, cy8, r8, BCOL[s], BCOL[s + 1], BCOL[s + 2], K, (K * 70) >> 8, 0, 0);
    } else {
      const rl = (r8 * 9) >> 4;
      const off = (r8 * 5) >> 4;
      const ang = st.ph[i] >> 6;
      const step3 = lobes === 2 ? 512 : 341;
      for (let k = 0; k < lobes; k++) {
        const a = (ang + k * step3) & 1023;
        const sk = clampi(sd + k - 1, 0, 7) * 3;
        blob(fb, cx8 + ((SIN[(a + 256) & 1023] * off) >> 14), cy8 + ((SIN[a] * off) >> 14), rl, BCOL[sk], BCOL[sk + 1], BCOL[sk + 2], K, (K * 60) >> 8, 0, 0);
      }
    }
  }

  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
