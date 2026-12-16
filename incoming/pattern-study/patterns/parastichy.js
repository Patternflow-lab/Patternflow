// ===== Patternflow pattern =====
// Title:   Parastichy
// Family:  phyllotaxis
// Idea:    New buds appear one at a time on the rim of a growing tip, each in the gap where the buds already there crowd it least, and the stem carries them down as it grows, so spirals assemble themselves from that one rule; whenever the budding quickens or slows the spirals change their count between neighbouring Fibonacci numbers, and far down the stem the old scales open into glowing cups.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 536; Douady and Couder's inhibition model of phyllotaxis (1992, 1996) on van Iterson's cylinder (1907)
// Round:   536
// ===============================
// @matrix 64x128
// @knobs Budding=-1..1, Whorl=0..4, Bloom=-1..1, Stray=-1..1
//
// Knob 1: Budding. How much stem grows between one bud and the next, so how big the scales are and how many spirals wind round. At -1 the buds come thick and small and the column is wound with many fine spirals; at the opening, 0, eight and thirteen spirals cross; at 1 the buds come seldom, the scales are wide and only two or three spirals are left.
// Knob 2: Whorl. How many buds the tip makes at once, spaced evenly round it: one at 0, so a single spiral of buds, two, three at the opening, four, five at 4. More at once winds the column in that many interleaved spirals or stacks the buds in rings.
// Knob 3: Bloom. How far down the stem the old scales ripen and open. At -1 no scale opens on the panel; at the opening the lower third turns gold and opens into cups that glow from inside; at 1 they open soon after they bud.
// Knob 4: Stray. How far each bud lands from the gap the rule found. At -1 the lattice is perfect; at the opening it is a living lattice with a slip now and then; at 1 the buds land loosely, spirals break and mend in patches.
//
// The column. A stem 64 LEDs across stands the height of the panel, lit from the upper left, its tip above the top edge. Every scale is the patch of stem nearer its bud than any other, drawn as a dome with a dark seam round it.
//
// Time. The stem grows 4 LEDs a second, so a bud takes about 40 s to cross the panel. The budding wanders on its own, about one part in four, on two slow cycles of 98 s and 268 s, so the spiral count changes every minute or two and the change rides down the stem. Turning Budding or Whorl makes the stem surge for a few seconds so the new spirals reach the bottom sooner.
//
// The device twin, parastichy.h, draws the same frames: everything below is integer arithmetic on tables built from integers at load, the clocks count microseconds, and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const MAXB = 2048, MASK = MAXB - 1;
const CS = 201, CS8 = CS * 256, HALF8 = CS8 >> 1; // the stem's girth, LED of surface
const Y0_8 = -12 * 256, YEND8 = (H + 16) * 256; // where a bud appears and where it is let go
const NC = 120; // candidate places tried round the tip per bud
const V8 = 1024; // growth, Q8 LED a second
const BIG = 0x3fffffff;
const LX = -115, LY = -141, LZ = 179; // the light, Q8
const STRIPES = 13;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
// the height of a unit sphere from r^2 in Q8, Q8
const NZ = new Int32Array(257);
for (let i = 0; i <= 256; i++) NZ[i] = isqrt((256 - i) * 256);
// the inhibition a bud puts on a place at distance^2/s^2 = i/256: 1 / (q + 0.05)^1.5, Q16, cut at q = 16
const F = new Int32Array(4096);
for (let i = 0; i < 4096; i++) {
  const m = i + 13;
  const v = Math.floor(4294967296 / (m * isqrt(m << 8)));
  F[i] = v > 1048576 ? 1048576 : v;
}
// 2^(j/256 - 1) in Q16, j = 0..512
const EXP2 = new Int32Array(513);
EXP2[0] = 32768;
for (let j = 1; j <= 512; j++) EXP2[j] = Math.floor((EXP2[j - 1] * 65713) / 65536);
// the highlight, from the light term in Q8
const SPEC = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  let p = i;
  for (let k = 0; k < 4; k++) p = (p * p) >> 8;
  SPEC[i] = p;
}
// every column of the panel: where on the stem's girth it looks (Q8 LED of surface, 0 at the front) and how the light falls there
const UX8 = new Int32Array(W), CA = new Int32Array(W), CB = new Int32Array(W);
for (let x = 32; x < W; x++) {
  const t = (2 * x - 63) * 256; // sin theta, Q14
  let a = 0;
  while (SIN[a + 1] <= t) a++;
  const frac = Math.floor(((t - SIN[a]) << 8) / (SIN[a + 1] - SIN[a]));
  const u8 = Math.floor(((a << 8) + frac) * 201 / 1024);
  UX8[x] = u8;
  UX8[63 - x] = -u8;
  const c14 = isqrt(268435456 - t * t);
  const s8 = t >> 6, c8 = c14 >> 6;
  CA[x] = (LX * c8 - LZ * s8) >> 8;
  CB[x] = (LX * s8 + LZ * c8) >> 8;
  CA[63 - x] = (LX * c8 + LZ * s8) >> 8;
  CB[63 - x] = (-LX * s8 + LZ * c8) >> 8;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    bu: new Int32Array(MAXB), bb: new Int32Array(MAXB), bf: new Uint8Array(MAXB), bt: new Uint8Array(MAXB),
    head: 0, tail: 0, odo: 0, rem: 0, gap: 0, ev: 0,
    ph1: rnd32(), ph2: rnd32(), sg: 0,
    k1: 0, k3: 0, k4: 0, nw: 0, started: false,
    d1: new Int32Array(NPX), d2: new Int32Array(NPX), id: new Int16Array(NPX),
    rr: new Int32Array(H), rg: new Int32Array(H), rb: new Int32Array(H), ro: new Int32Array(H),
  };
}

// the scale spacing in Q4 LED, from Budding and the wander
function spacing(s) {
  let s4 = (176 * EXP2[s.k1 + 256]) >> 16;
  const w = 256 + ((SIN[s.ph1 >>> 22] * 34) >> 14) + ((SIN[s.ph2 >>> 22] * 22) >> 14);
  return (s4 * w) >> 8;
}

// one budding: nw buds round the tip, at the evenly spaced places where the buds nearby press least
function bud(s, s4) {
  const nw = s.nw;
  const inv = Math.floor(16777216 / (s4 * s4));
  const reach = s4 * 48; // three spacings, Q8
  const r4 = s4 * 4; // four spacings, Q4
  const span = Math.floor(CS8 / nw);
  let best = 0x7fffffff, bc = 0;
  for (let c = 0; c < NC; c++) {
    const u0 = Math.floor((c * span) / NC);
    let e = 0;
    let j = s.tail, n = 0;
    while (j !== s.head && n < 400) {
      j = (j - 1) & MASK;
      const dy = Y0_8 - (Y0_8 + ((s.odo - s.bb[j]) | 0));
      if (-dy > reach) break;
      n++;
      const dy4 = dy >> 4;
      for (let k = 0; k < nw; k++) {
        let dx = u0 + Math.floor((k * CS8) / nw) - s.bu[j];
        dx = ((dx % CS8) + CS8) % CS8;
        if (dx > HALF8) dx -= CS8;
        const dx4 = dx >> 4;
        if (dx4 > r4 || dx4 < -r4) continue;
        const q = ((dx4 * dx4 + dy4 * dy4) * inv) >> 16;
        if (q < 4096) e += F[q];
      }
    }
    if (e < best) { best = e; bc = u0; }
  }
  const amp = (s4 * 16 * ((s.k4 + 256) >> 1)) >> 9;
  const jit = rndi(2 * amp + 1) - amp;
  for (let k = 0; k < nw; k++) {
    if (((s.tail + 1) & MASK) === s.head) s.head = (s.head + 1) & MASK;
    let u = bc + Math.floor((k * CS8) / nw) + jit;
    u = ((u % CS8) + CS8) % CS8;
    s.bu[s.tail] = u;
    s.bb[s.tail] = (s.odo - s.gap) | 0;
    s.bf[s.tail] = s.ev % STRIPES;
    s.bt[s.tail] = rndi(64);
    s.tail = (s.tail + 1) & MASK;
  }
  s.ev = (s.ev + 1) % 65536;
}

// grow the stem by d8 (Q8 LED), budding on the way
function grow(s, d8) {
  const s4 = spacing(s);
  const ev8 = Math.floor((((s4 * s4 * 222) >> 8) * s.nw) / CS); // stem grown per budding, Q8 LED
  let left = d8;
  while (s.gap + left >= ev8) {
    const adv = ev8 - s.gap;
    s.odo = (s.odo + adv) | 0;
    left -= adv;
    s.gap = 0;
    bud(s, s4);
  }
  s.odo = (s.odo + left) | 0;
  s.gap += left;
  while (s.head !== s.tail && Y0_8 + ((s.odo - s.bb[s.head]) | 0) > YEND8) s.head = (s.head + 1) & MASK;
}

function step(s, us) {
  s.ph1 = (s.ph1 + us * 44) >>> 0;
  s.ph2 = (s.ph2 + us * 16) >>> 0;
  const sp = V8 + ((V8 * s.sg) >> 8);
  const tot = s.rem + us * sp;
  const d8 = Math.floor(tot / 1000000);
  s.rem = tot - d8 * 1000000;
  s.sg -= (s.sg * (us >> 8)) >> 13;
  grow(s, d8);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  const k1 = cl(kv[0]);
  let li = Math.floor(kv[1] + 0.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  s.k3 = cl(kv[2]); s.k4 = cl(kv[3]);
  if (s.started && (k1 !== s.k1 || li + 1 !== s.nw)) s.sg = 768;
  s.k1 = k1;
  s.nw = li + 1;
  if (!s.started) {
    s.started = true;
    for (let k = 0; k < 480; k++) step(s, 100000);
    s.sg = 0;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.started) update(0, null, params);
  const s = params.st;
  const { d1, d2, id } = s;
  d1.fill(BIG); d2.fill(BIG); id.fill(-1);
  const s4 = spacing(s);
  const rb8 = (s4 * 230) >> 4; // splat reach, Q8
  const front = (CS8 >> 2) + rb8;
  for (let j = s.head; j !== s.tail; j = (j + 1) & MASK) {
    let ur = s.bu[j];
    if (ur > HALF8) ur -= CS8;
    if (ur > front || ur < -front) continue;
    const by8 = Y0_8 + ((s.odo - s.bb[j]) | 0);
    let y0 = (by8 - rb8) >> 8, y1 = (by8 + rb8) >> 8;
    if (y1 < 0 || y0 >= H) continue;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    let x0 = 0;
    while (x0 < W && UX8[x0] < ur - rb8) x0++;
    let x1 = x0;
    while (x1 < W && UX8[x1] <= ur + rb8) x1++;
    for (let y = y0; y <= y1; y++) {
      const dy4 = ((y << 8) + 128 - by8) >> 4;
      const dyy = dy4 * dy4;
      const row = y * W;
      for (let x = x0; x < x1; x++) {
        const dx4 = (UX8[x] - ur) >> 4;
        const d = dx4 * dx4 + dyy;
        const i = row + x;
        if (d < d1[i]) { d2[i] = d1[i]; d1[i] = d; id[i] = j; }
        else if (d < d2[i]) d2[i] = d;
      }
    }
  }

  // the stem's colour down its length: young jade at the tip, deep green, gold, and an open glowing cup below the bloom line
  const yb = 140 - (((s.k3 + 256) * 100) >> 9);
  for (let y = 0; y < H; y++) {
    const a = y < yb - 46 ? 0 : y > yb ? 256 : ((y - yb + 46) * 256) / 46 | 0;
    const g0 = y * 2 > 256 ? 256 : y * 2;
    let r = 120 - ((g0 * 90) >> 8), g = 220 - ((g0 * 70) >> 8), b = 150 - ((g0 * 60) >> 8);
    r += ((230 - r) * a) >> 8; g += ((160 - g) * a) >> 8; b += ((40 - b) * a) >> 8;
    s.rr[y] = r; s.rg[y] = g; s.rb[y] = b;
    const o = y < yb ? 0 : y > yb + 24 ? 256 : ((y - yb) * 256) / 24 | 0;
    s.ro[y] = o;
  }

  const inv1 = Math.floor(65536 / s4);
  const invq = Math.floor(16777216 / (s4 * s4));
  for (let y = 0; y < H; y++) {
    const row = y * W;
    const R0 = s.rr[y], G0 = s.rg[y], B0 = s.rb[y], op = s.ro[y];
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const j = id[i];
      if (j < 0) { display.setPixel(x, y, 2, 4, 4); continue; }
      let ur = s.bu[j];
      if (ur > HALF8) ur -= CS8;
      const by8 = Y0_8 + ((s.odo - s.bb[j]) | 0);
      const dx8 = UX8[x] - ur, dy8 = (y << 8) + 128 - by8;
      let qn = (d1[i] * invq) >> 14; // r^2 over (s/2)^2, Q8
      if (qn > 256) qn = 256;
      const nz = NZ[qn];
      let nx = (dx8 * inv1) >> 11, ny = (dy8 * inv1) >> 11;
      nx = nx > 256 ? 256 : nx < -256 ? -256 : nx;
      ny = ny > 256 ? 256 : ny < -256 ? -256 : ny;
      let lit = (nx * CA[x] + nz * CB[x] + ny * LY) >> 8;
      if (lit < 0) lit = 0;
      if (lit > 256) lit = 256;
      let seam = 256;
      if (d2[i] < BIG) {
        const e = ((d2[i] - d1[i]) * inv1) >> 12; // the gap to the next bud's patch, Q8 LED
        seam = (e * 183) >> 8;
        if (seam > 256) seam = 256;
      }
      const tone = 216 + s.bt[j] + (s.bf[j] < 6 ? 0 : -24);
      let L = 40 + ((lit * 200) >> 8);
      let r = (R0 * L) >> 8, g = (G0 * L) >> 8, b = (B0 * L) >> 8;
      const sp = SPEC[lit];
      r += (sp * 120) >> 8; g += (sp * 130) >> 8; b += (sp * 110) >> 8;
      if (op > 0) {
        const hole = (op * 150) >> 8;
        if (qn < hole) {
          const gl = 256 - ((qn << 8) / (hole + 1) | 0);
          r += (((255 - r) * gl) >> 8) * op >> 8;
          g += (((110 - g) * gl) >> 8) * op >> 8;
          b += (((40 - b) * gl) >> 8) * op >> 8;
        }
      }
      r = (((r * tone) >> 8) * seam) >> 8;
      g = (((g * tone) >> 8) * seam) >> 8;
      b = (((b * tone) >> 8) * seam) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
