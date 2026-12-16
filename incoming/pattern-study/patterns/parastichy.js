// ===== Patternflow pattern =====
// Title:   Parastichy
// Family:  phyllotaxis
// Idea:    New buds appear on the rim of a growing tip, each in the gap where the buds already there crowd it least, and the stem carries them down as it grows, so spirals assemble themselves from that one rule and re-form with a new count whenever the budding quickens or slows; far down the stem the old scales lift apart and glow inside.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 536; Douady and Couder's inhibition model of phyllotaxis (1992, 1996) on van Iterson's cylinder (1907)
// Round:   536
// ===============================
// @matrix 64x128
// @knobs Budding=-1..1, Whorl=0..4, Bloom=-1..1, Stray=-1..1
//
// Knob 1: Budding. How much stem grows between one budding and the next, so how big the scales are and how many spirals wind round. At -1 the scales come at two thirds the size and twelve to twenty-seven spirals cross; at the opening, 0, between nine and eighteen; at 1 the scales are twice the size and three to nine spirals are left.
// Knob 2: Whorl. How many buds the tip makes at once, spaced evenly round it: one at 0, two, three at the opening, four, five at 4. Every spiral count is a multiple of it, so three at once winds the column in sets of three and five at once in sets of five.
// Knob 3: Bloom. How far down the stem the old scales ripen and open. At -1 only the foot of the stem turns gold and no scale opens; at the opening the lower third goes bronze and each scale there lifts off the one below and glows inside; at 1 they open from a third of the way down.
// Knob 4: Stray. How far each bud lands from the gap the rule found. At -1 the lattice is perfect; at the opening a bud lands up to a quarter of a spacing off and the spirals slip now and then; at 1 up to half a spacing, so the spirals break and mend in patches.
//
// The column. A stem 56 LEDs across stands the height of the panel with 4 dark LEDs either side, lit from the upper left, its tip above the top edge. Each scale is a dome two thirds of the spacing it budded at, and every older scale lies over the base of the younger ones above it, so only their rounded tops show, as on an artichoke.
//
// Time. The stem grows 4 LEDs a second, so a bud takes about 35 s to cross the panel. The budding wanders on its own, about a third either way, on two slow cycles of 65 s and 179 s. A scale keeps the size it budded at, so zones of big and small scales ride down the stem and the spirals re-form where one zone meets the next. Turning Budding or Whorl makes the stem surge for a few seconds so the new spirals reach the bottom sooner.
//
// The device twin, parastichy.h, draws the same frames: everything below is integer arithmetic on tables built from integers at load, the clocks count microseconds, every random number is one 32-bit draw, and each frame redraws every other row.

const W = 64, H = 128, NPX = W * H;
const MAXB = 2048, MASK = MAXB - 1;
const SR = 28; // the stem's radius, LED: it stands 56 across with 4 dark LEDs either side
const CS = 176, CS8 = CS * 256, HALF8 = CS8 >> 1; // its girth, LED of surface
const Y0_8 = -12 * 256, YEND8 = (H + 16) * 256; // where a bud appears and where it is let go
const V8 = 1024; // growth, Q8 LED a second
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
const F = new Int32Array(4097);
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
// every column of the panel: where on the stem's girth it looks, Q8 LED of surface, 0 at the front, and far off the girth beside the stem
const UX8 = new Int32Array(W);
for (let x = 32; x < W; x++) {
  if (2 * x - 63 > 2 * SR) { UX8[x] = 1 << 20; UX8[63 - x] = -(1 << 20); continue; }
  const t = Math.floor(((2 * x - 63) * 8192) / SR); // sin theta, Q14
  let a = 0;
  while (SIN[a + 1] <= t) a++;
  const frac = Math.floor(((t - SIN[a]) << 8) / (SIN[a + 1] - SIN[a]));
  const u8 = Math.floor(((a << 8) + frac) * CS / 1024);
  UX8[x] = u8;
  UX8[63 - x] = -u8;
}

// a circle's half width by height, Q8 of its radius: HW[k] = sqrt(1 - (k/64)^2)
const HW = new Int32Array(65);
for (let k = 0; k <= 64; k++) HW[k] = isqrt((4096 - k * k) * 16);
// the first column that looks at or right of u LED of surface, u = -52..52
const XU = new Int32Array(105);
for (let u = -52; u <= 52; u++) {
  let x = 0;
  while (x < W && UX8[x] < u * 256) x++;
  XU[u + 52] = x;
}
// a scale's light falling to its seam, by r^2 over (s/2)^2 in Q8
const ED = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  const t = q < 140 ? 256 : Math.floor(((256 - q) * 256) / 116);
  ED[q] = (t * (512 - t)) >> 8;
}
// the light on a scale in 29 levels, close together near the top where the highlight is: the level of a light term 0..256, and the light term a level stands for
const LI = new Int32Array(257), LV = new Int32Array(32);
for (let i = 0; i <= 256; i++) LI[i] = i < 192 ? i >> 4 : 12 + ((i - 192) >> 2);
for (let l = 0; l < 32; l++) {
  const v = l < 12 ? (l << 4) + 8 : 192 + ((l - 12) << 2) + 2;
  LV[l] = v > 256 ? 256 : v;
}
// a scale seen from its bud, nx and ny in 1/32 of a half spacing: its light level, the fall to the seam and r^2,
// packed as level | fall << 5 | r^2 << 14, or -1 past the rim
const TN = 68, TO = 34;
const TAB = new Int32Array(TN * TN);
for (let ty = 0; ty < TN; ty++) {
  for (let tx = 0; tx < TN; tx++) {
    const nx = ((tx - TO) << 3) + 4, ny = ((ty - TO) << 3) + 4;
    const qn = (nx * nx + ny * ny) >> 8;
    if (qn >= 256) { TAB[ty * TN + tx] = -1; continue; }
    let lit = (nx * LX + NZ[qn] * LZ + ny * LY) >> 8;
    lit = lit < 0 ? 0 : lit > 256 ? 256 : lit;
    TAB[ty * TN + tx] = LI[lit] | (ED[qn] << 5) | (qn << 14);
  }
}
// the stem's own roundness, lit from the left: brightness by column, Q8
const CSH = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const e = 2 * x - 63;
  if (e > 2 * SR || e < -2 * SR) continue;
  const t = ((e * 8192) / SR) | 0; // toward zero, as C divides
  const c14 = isqrt(268435456 - t * t);
  const v = (LX * (t >> 6) + LZ * (c14 >> 6)) >> 8;
  CSH[x] = 56 + Math.floor(((v < 0 ? 0 : v) * 200) / 213); // 213 is the light's length
}
// a scale's own tone, one of eight, a little brighter on five of every thirteen buds so the spirals they make stand out,
// times the stem's roundness: by tone and column, Q8
const KT = new Int32Array(16 * W);
for (let l = 0; l < 16; l++) for (let x = 0; x < W; x++) KT[l * W + x] = (((l < 8 ? 172 : 196) + ((l & 7) << 3)) * CSH[x]) >> 8;
const NB = 400; // nearby buds a budding looks at
const NC1 = 40; // coarse places round the tip, then nine fine ones round the best

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    bu: new Int32Array(MAXB), bb: new Int32Array(MAXB), bt: new Uint8Array(MAXB), bs: new Uint16Array(MAXB),
    head: 0, tail: 0, odo: 0, rem: 0, gap: 0, ev: 0,
    ph1: rnd32(), ph2: rnd32(), sg: 0,
    k1: 0, k3: 0, k4: 0, nw: 0, started: false,
    cov: new Uint8Array(NPX), col: new Int32Array(NPX), fr: 0, nbu: new Int32Array(NB), nby: new Int32Array(NB),
    yb: -1, lut: new Int32Array(H * 32), ro: new Int32Array(H), rc: new Int32Array(H), rq: new Int32Array(H),
  };
}

// the scale spacing in Q4 LED, from Budding and the wander
function spacing(s) {
  let s4 = (188 * EXP2[256 + (s.k1 < 0 ? (s.k1 * 154) >> 8 : s.k1)]) >> 16; // 0.66 to 2 times
  const w = 256 + ((SIN[s.ph1 >>> 22] * 60) >> 14) + ((SIN[s.ph2 >>> 22] * 36) >> 14);
  s4 = (s4 * w) >> 8;
  return s4 < 112 ? 112 : s4;
}

// the press nw evenly spaced buds at u0 would feel from the buds nearby
function press(s, u0, n, inv, r4) {
  const nw = s.nw, r8 = r4 * 2;
  let e = 0;
  for (let k = 0; k < nw; k++) {
    const uk = u0 + Math.floor((k * CS8) / nw);
    for (let m = 0; m < n; m++) {
      let dx = uk - s.nbu[m];
      dx -= dx > HALF8 ? CS8 : 0;
      dx += dx < -HALF8 ? CS8 : 0;
      let a = dx >> 4;
      a = a < 0 ? -a : a;
      a = a > r8 ? r8 : a;
      let q = ((a * a + s.nby[m]) * inv) >> 16;
      q = q > 4096 ? 4096 : q;
      e += a <= r4 ? F[q] : 0;
    }
  }
  return e;
}

// one budding: nw buds round the tip, at the evenly spaced places where the buds nearby press least
function bud(s, s4) {
  const nw = s.nw;
  const inv = Math.floor(16777216 / (s4 * s4));
  const reach = s4 * 40; // two and a half spacings, Q8
  const r4 = s4 * 4;
  const span = Math.floor(CS8 / nw);
  let n = 0;
  for (let j = s.tail; j !== s.head && n < NB; ) {
    j = (j - 1) & MASK;
    const dy = (s.odo - s.bb[j]) | 0;
    if (dy > reach) break;
    const dy4 = dy >> 4;
    s.nbu[n] = s.bu[j];
    s.nby[n] = dy4 * dy4;
    n++;
  }
  let best = 0x7fffffff, bc = 0;
  for (let c = 0; c < NC1; c++) {
    const u0 = Math.floor((c * span) / NC1);
    const e = press(s, u0, n, inv, r4);
    if (e < best) { best = e; bc = u0; }
  }
  const st = Math.floor(span / NC1);
  const b0 = bc;
  for (let f = 0; f < 9; f++) {
    if (f === 4) continue;
    const u0 = b0 + (((f - 4) * st) >> 2);
    const e = press(s, u0, n, inv, r4);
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
    s.bt[s.tail] = rndi(8) + (s.ev % STRIPES < 5 ? 8 : 0);
    s.bs[s.tail] = s4;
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
  s.ph1 = (s.ph1 + us * 66) >>> 0;
  s.ph2 = (s.ph2 + us * 24) >>> 0;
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

// the stem's colour down its length runs from young jade at the tip through deep green to gold. Below the bloom line it is dark bronze round open cups;
// each row keeps its colour at the 29 light levels, packed r | g << 8 | b << 16, and the size of its cups
function paint(s) {
  const yb = 140 - (((s.k3 + 256) * 100) >> 9);
  if (yb === s.yb) return;
  s.yb = yb;
  for (let y = 0; y < H; y++) {
    const a = y < yb - 46 ? 0 : y > yb ? 256 : ((y - yb + 46) * 256) / 46 | 0;
    const o = y < yb ? 0 : y > yb + 24 ? 256 : ((y - yb) * 256) / 24 | 0;
    let r = 120 - ((y * 2 * 90) >> 8), g = 220 - ((y * 2 * 70) >> 8), b = 150 - ((y * 2 * 60) >> 8);
    r += ((230 - r) * a) >> 8; g += ((160 - g) * a) >> 8; b += ((40 - b) * a) >> 8;
    r += ((110 - r) * o) >> 8; g += ((52 - g) * o) >> 8; b += ((30 - b) * o) >> 8;
    for (let l = 0; l < 32; l++) {
      const v = LV[l], d = 40 + ((v * 215) >> 8), h = SPEC[v];
      let cr = (r * d + 120 * h) >> 8, cg = (g * d + 130 * h) >> 8, cb = (b * d + 110 * h) >> 8;
      cr = cr > 255 ? 255 : cr; cg = cg > 255 ? 255 : cg; cb = cb > 255 ? 255 : cb;
      s.lut[y * 32 + l] = cr | (cg << 8) | (cb << 16);
    }
    const cup = o === 0 ? 0 : 20 + ((o * 44) >> 8); // the cup's r^2, Q8 of the dome's
    s.ro[y] = cup;
    s.rc[y] = Math.floor(65536 / (cup + 1));
    s.rq[y] = 256 - ((o * 72) >> 8); // an open scale's edge lifts off the one below, and the gap is dark
  }
}

const CUPUP = 7; // the cup's centre above the bud's, 1/32 of the dome's radius

export function draw(display, params) {
  if (!params.st || !params.st.started) update(0, null, params);
  const s = params.st;
  const { cov, col, lut } = s;
  paint(s);
  // every other row is drawn afresh each frame, the first frame all of them; the stem moves an eighth of an LED a frame
  const par = s.fr & 1, dy = s.fr === 0 ? 1 : 2;
  s.fr = (s.fr & 1) + 1; // 0, then 1, 2, 1, 2
  for (let y = dy === 1 ? 0 : par; y < H; y += dy) col.fill(0, y * W, y * W + W);
  // each bud on the front of the stem is a dome two thirds of the spacing it budded at across, the oldest drawn first and each LED
  // taken by the first dome to cover it, so every older scale lies over the base of the younger ones above it
  cov.fill(0);
  for (let j = s.head; j !== s.tail; j = (j + 1) & MASK) {
    let ur = s.bu[j];
    if (ur > HALF8) ur -= CS8;
    const rd8 = (s.bs[j] * 160) >> 4; // the dome's radius, Q8 LED
    const front = (CS8 >> 2) + rd8;
    if (ur > front || ur < -front) continue;
    const by8 = Y0_8 + ((s.odo - s.bb[j]) | 0);
    let y0 = (by8 - rd8) >> 8, y1 = (by8 + rd8) >> 8;
    if (y1 < 0 || y0 >= H) continue;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const kt = s.bt[j] * W;
    const ird = Math.floor(16777216 / rd8);
    const inv1 = Math.floor(524288 / rd8); // Q8 LED to the scale table's 32 steps a radius, Q14
    if (dy === 2 && (y0 & 1) !== par) y0++;
    for (let y = y0; y <= y1; y += dy) {
      const dy8 = (y << 8) + 128 - by8;
      const ady = dy8 < 0 ? -dy8 : dy8;
      if (ady > rd8) continue;
      const hw = (rd8 * HW[(ady * ird) >> 18]) >> 8;
      const ul = ur - hw, uh = ur + hw;
      let ui = (ul >> 8) + 52;
      ui = ui < 0 ? 0 : ui > 104 ? 104 : ui;
      let x = XU[ui];
      while (x < W && UX8[x] < ul) x++;
      const ty = ((dy8 * inv1) >> 14) + TO;
      // the cup sits a little above the bud, in the part of the scale the older one below leaves showing
      const tyo = ty - TO + CUPUP, qy = tyo * tyo;
      const trow = ty * TN + TO, mrow = (TO - tyo - CUPUP) * TN + TO;
      const row = y * W, lr = y * 32, cup = s.ro[y];
      if (cup === 0) {
        for (; x < W && UX8[x] <= uh; x++) {
          if (cov[row + x]) continue;
          const tx = ((UX8[x] - ur) * inv1) >> 14;
          const T = TAB[trow + tx];
          if (T < 0) continue;
          cov[row + x] = 1;
          const m = (((T >> 5) & 511) * KT[kt + x]) >> 8;
          const c = lut[lr + (T & 31)];
          col[row + x] = ((((c & 0xff00ff) * m) >>> 8) & 0xff00ff) | (((((c >> 8) & 255) * m) >> 8) << 8);
        }
        continue;
      }
      const icup = s.rc[y], gap = s.rq[y];
      for (; x < W && UX8[x] <= uh; x++) {
        if (cov[row + x]) continue;
        const tx = ((UX8[x] - ur) * inv1) >> 14;
        const T = TAB[trow + tx];
        if (T < 0) continue;
        cov[row + x] = 1;
        if (T >> 14 >= gap) continue;
        const k = KT[kt + x];
        const qn = (tx * tx + qy) >> 2;
        if (qn >= cup) {
          const m = (((T >> 5) & 511) * k) >> 8;
          const c = lut[lr + (T & 31)];
          col[row + x] = ((((c & 0xff00ff) * m) >>> 8) & 0xff00ff) | (((((c >> 8) & 255) * m) >> 8) << 8);
          continue;
        }
        // an open scale: a cup whose far wall takes a little light and whose floor glows
        const Tm = TAB[mrow - tx];
        let r = 0, g = 0, b = 0;
        if (Tm >= 0) {
          const lv = Tm & 31, c = lut[lr + (lv > 11 ? 11 : lv)], e = ((Tm >> 5) & 511) >> 1; // a hollow has no gloss
          r = ((c & 255) * e) >> 8; g = (((c >> 8) & 255) * e) >> 8; b = ((c >> 16) * e) >> 8;
        }
        const gl = 256 - ((qn * icup) >> 8);
        const g2 = (gl * gl) >> 8, g3 = (g2 * gl) >> 8;
        r += g2; g += (60 * g2 + 130 * g3) >> 8; b += (20 * g2 + 30 * g3) >> 8;
        r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
        col[row + x] = ((r * k) >> 8) | (((g * k) >> 8) << 8) | (((b * k) >> 8) << 16);
      }
    }
  }
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const c = col[i];
      if (c) display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
