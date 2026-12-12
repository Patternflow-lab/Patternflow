// ===== Patternflow pattern =====
// Title:   Narrows
// Family:  lightbudget
// Idea:    A fixed amount of light comes up under a dark sheet in which discs keep growing and jostling, and it can only get out through the gaps between them, so each patch of the panel gives out about the same light: wide gaps glow dim, closing ones burn up to white, a lamp wandering under the sheet turns the light amber where it passes, and when the squeeze grows too great the most pressed disc gives way and the light it held spreads out through the gaps from its hole.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 429
// Round:   429
// ===============================
// @matrix 64x128
// @knobs Hold=-1..1, Discs=0..4, Stick=-1..1, Order=0..1
//
// Knob 1: Hold. How much summed overlap a disc takes before it gives way, from a quarter of an LED at -1 to three LEDs at 1. Low lets discs burst at a touch and leaves wide dim pools; high jams them tight, so the narrows burn white and bursts come less often.
// Knob 2: Discs. How many discs share the sheet: 10 at 0, 28 at 2 and 40 at 4, from a few coarse discs with a mean radius of 17 LEDs to a fine foam of 9.
// Knob 3: Stick. Within four LEDs of touching, neighbours push apart below 0 and pull together above it, so the gaps even out or the discs gather in clumps around wider pools.
// Knob 4: Order. At 0 the discs grow at rates up to four times apart and may reach 2.4 times the mean radius, so giants sit among small ones; at 1 they all grow alike and stop at 1.3 times.

const W = 64;
const H = 128;
const BW = 16; // 4x4 LED blocks across
const BH = 32; // and down
const MAXD = 72; // discs at most
const M4 = 48; // how far past its edge a disc is drawn, 1/16 LED
const RIMW = 40; // how deep the light reaches into a disc's rim, 1/16 LED
const CAP12 = 28 * 4096; // the largest radius, 1/4096 LED
const EDGE = 8 * 256; // how far the sheet runs past the panel, 1/256 LED

// --- tables, all from integer arithmetic so the twin builds the same ones ---

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a distance in 1/16 LED from its square in 1/2 LED^2
const SQ = new Uint16Array(2048);
for (let i = 0; i < 2048; i++) SQ[i] = isqrt(i * 128);

// the light a disc's rim catches, by depth inside the edge in 1/16 LED, of 256
const RIMT = new Uint16Array(RIMW + 1);
for (let k = 0; k <= RIMW; k++) {
  const t = 256 - ((k * 256) / RIMW | 0);
  RIMT[k] = (((t * t) >> 8) * 110) >> 8;
}

// how much of the light comes out at each distance from the nearest disc edge, 1/16 LED, of 256:
// it leaks out from under the discs, so a gap glows along its shores and a narrow gap is all shore
const EDGET = new Uint16Array(M4 + 1);
for (let k = 0; k <= M4; k++) {
  const t = 256 - ((k * 256) / M4 | 0);
  EDGET[k] = 56 + ((((t * t) >> 8) * 584) >> 8);
}

// a block's distance in 1/16 block from its square in blocks, for the flood rings
const DQ = new Uint16Array(1536);
for (let q = 0; q < 1536; q++) DQ[q] = isqrt(q << 8);

// the flood's ring across its front, by distance in 1/16 block, of 256
const RINGT = new Uint16Array(48);
for (let k = 0; k < 48; k++) {
  const t = 256 - ((k * k * 256) / (48 * 48) | 0);
  RINGT[k] = (t * t) >> 8;
}

// by the distance field s + GOFF: how much way out an LED gives the light (OPT), and how much
// light it shows, the shore glow with the rim's catch inside the edge added (GT)
const GOFF = 448;
const OPT = new Uint16Array(GOFF + M4 + 1);
const GT = new Uint16Array(GOFF + M4 + 1);
for (let s = -GOFF; s <= M4; s++) {
  const o = s >= 8 ? EDGET[s] : s > -8 ? ((s + 8) * EDGET[s < 0 ? 0 : s]) >> 4 : 0;
  OPT[s + GOFF] = o;
  GT[s + GOFF] = o + (s < 8 && s > -RIMW ? RIMT[s > 0 ? 0 : -s] : 0);
}

// each column's place between block centres
const BX0 = new Uint8Array(W);
const FX = new Uint16Array(W);
for (let x = 0; x < W; x++) {
  const u = 64 * x - 96;
  BX0[x] = u < 0 ? 0 : u >> 8 > BW - 2 ? BW - 2 : u >> 8;
  FX[x] = u < 0 ? 0 : u >> 8 > BW - 2 ? 255 : u & 255;
}

// light to colour: each channel L^2 / (L^2 + K^2). Far from the lamp blue rises first and red
// last, so thin light is a deep blue and crowded light bleaches through pale cyan to white; over
// the lamp the order turns round and the light goes from ember red through amber to white.
// Sixteen steps of the lamp's warmth, 256 of light, where 16 is the nominal light
const TONE = new Uint8Array(16 * 256 * 3);
{
  const KB = [150, 60, 20];
  const KW = [20, 60, 150];
  for (let l = 0; l < 16; l++) {
    const wv = ((l * 256) / 15) | 0;
    for (let i = 0; i < 256; i++) {
      const L = i * 2;
      for (let c = 0; c < 3; c++) {
        const b = ((255 * L * L) / (L * L + KB[c] * KB[c])) | 0;
        const w = ((255 * L * L) / (L * L + KW[c] * KW[c])) | 0;
        TONE[(l * 256 + i) * 3 + c] = (b * (256 - wv) + w * wv) >> 8;
      }
    }
  }
}

// a smooth wave from a 16-bit phase, -16384..16384, from Bhaskara's approximation
function wave(p) {
  p &= 65535;
  const neg = p >= 32768;
  const h = (p & 32767) >> 6; // 0..511
  const v = h * (512 - h);
  const q = ((v * 262144) / (1310720 - 4 * v)) | 0;
  return neg ? -q : q;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    n: 0,
    x: new Int32Array(MAXD), // centre, 1/256 LED
    y: new Int32Array(MAXD),
    r: new Int32Array(MAXD), // radius, 1/4096 LED
    g: new Int32Array(MAXD), // growth, 1/4096 LED a second
    pop: new Uint8Array(MAXD),
    sq: new Int32Array(MAXD), // squeeze, 1/256 LED of overlap summed
    fx: new Int32Array(4), // floods: centre in blocks, age in us, energy
    fy: new Int32Array(4),
    fa: new Int32Array([4000000, 4000000, 4000000, 4000000]),
    fe: new Int32Array(4),
    cool: 0,
    spawnWait: 0,
    lamp1: 0x2f6b1c00,
    lamp2: 0x81a3e700,
    lamp3: 0x5c0d4a00,
    lamp4: 0xd3e95100,
    breath: 0x40000000,
    warm: false,
    hold: 0,
    target: 0,
    cap: CAP12,
    stick: 0,
    order: 0,
  };
}

function spawn(st) {
  let bx = 0;
  let by = 0;
  let best = -1 << 30;
  for (let k = 0; k < 10; k++) {
    const x = ((rnd32() >>> 16) * (W * 256 + 2 * EDGE) >>> 16) - EDGE;
    const y = ((rnd32() >>> 16) * (H * 256 + 2 * EDGE) >>> 16) - EDGE;
    let m = 1 << 30;
    for (let i = 0; i < st.n; i++) {
      if (st.pop[i]) continue;
      const dx = x - st.x[i];
      const dy = y - st.y[i];
      const s = isqrt(dx * dx + dy * dy) - (st.r[i] >> 4);
      if (s < m) m = s;
    }
    if (m > best) {
      best = m;
      bx = x;
      by = y;
    }
  }
  const i = st.n++;
  st.x[i] = bx;
  st.y[i] = by;
  st.r[i] = 2048;
  st.pop[i] = 0;
  st.sq[i] = 0;
  // area fed in: about 25 LED^2 a second, spread by up to two doublings either way as Order falls
  const u = (rnd32() >>> 20) - 2048; // -2048..2047
  const e = (u * (4096 - st.order)) >> 12; // -2048..2047 at Order 0
  st.g[i] = (1070 * expo(e * 2)) >> 12;
}

// 2^(e / 2048) in 1/4096, e from -6144 to 6144, from a cubic on each octave
function expo(e) {
  let sh = 0;
  while (e < 0) {
    e += 2048;
    sh--;
  }
  while (e >= 2048) {
    e -= 2048;
    sh++;
  }
  // 2^f for f in [0, 1): 1 + 0.6957 f + 0.2262 f^2 + 0.0781 f^3, f in 1/2048
  const f = e;
  let v = 4096 + ((f * 1425) >> 11);
  v += (((f * f) >> 11) * 463) >> 11;
  v += (((((f * f) >> 11) * f) >> 11) * 160) >> 11;
  return sh >= 0 ? v << sh : v >> -sh;
}

function remove(st, i) {
  const j = --st.n;
  st.x[i] = st.x[j];
  st.y[i] = st.y[j];
  st.r[i] = st.r[j];
  st.g[i] = st.g[j];
  st.pop[i] = st.pop[j];
  st.sq[i] = st.sq[j];
}

function burst(st, i) {
  st.pop[i] = 1;
  // a free flood slot, or the oldest
  let k = 0;
  for (let f = 1; f < 4; f++) if (st.fa[f] > st.fa[k]) k = f;
  st.fx[k] = st.x[i] >> 10;
  st.fy[k] = st.y[i] >> 10;
  st.fa[k] = 0;
  const r8 = st.r[i] >> 4;
  st.fe[k] = Math.min(1280, (r8 * r8) >> 12);
}

function step(st, us) {
  const bm = 256 + ((wave(st.breath >>> 16) * 230) >> 14); // the feed breathes
  // grow, and let the bursting ones shrink away
  for (let i = 0; i < st.n; i++) {
    if (st.pop[i]) {
      st.r[i] -= (40 * 4096 * (us >> 4)) >> 16;
      if (st.r[i] <= 0) {
        remove(st, i);
        i--;
      }
      continue;
    }
    // a steady feed of area: a seed shoots up, a big disc creeps
    if (st.r[i] < st.cap) {
      st.r[i] += (((st.g[i] * bm) >> 8) * (us >> 4)) / st.r[i] | 0;
      if (st.r[i] > st.cap) st.r[i] = st.cap;
    }
  }
  // push overlapping discs apart, twice
  const stick = st.stick;
  for (let it = 0; it < 2; it++) {
    const last = it === 1;
    if (last) for (let i = 0; i < st.n; i++) st.sq[i] = 0;
    for (let i = 0; i < st.n; i++) {
      if (st.pop[i]) continue;
      const ri = st.r[i] >> 4;
      for (let j = i + 1; j < st.n; j++) {
        if (st.pop[j]) continue;
        const rj = st.r[j] >> 4;
        const rr = ri + rj;
        const lim = rr + 1024;
        const dx = st.x[j] - st.x[i];
        if (dx > lim || dx < -lim) continue;
        const dy = st.y[j] - st.y[i];
        if (dy > lim || dy < -lim) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= lim * lim) continue;
        if (stick === 0 && d2 >= rr * rr) continue;
        let d = isqrt(d2);
        if (d === 0) d = 1;
        const ov = rr - d;
        let f;
        if (ov > 0) {
          f = ov >> 1;
          if (last) {
            st.sq[i] += ov;
            st.sq[j] += ov;
          }
        } else if (stick > 0) f = -((stick * (1024 + ov)) >> 16);
        else f = (-stick * (1024 + ov)) >> 16;
        if (f === 0) continue;
        const wi = ((rj << 8) / (rr + 1)) | 0;
        const mx = ((dx * f) / d) | 0;
        const my = ((dy * f) / d) | 0;
        st.x[i] -= (mx * wi) >> 8;
        st.y[i] -= (my * wi) >> 8;
        st.x[j] += (mx * (256 - wi)) >> 8;
        st.y[j] += (my * (256 - wi)) >> 8;
      }
    }
    // the sheet runs EDGE past the panel on every side, and its walls press too
    for (let i = 0; i < st.n; i++) {
      if (st.pop[i]) continue;
      const r8 = st.r[i] >> 4;
      let lo = r8 - EDGE;
      let hi = W * 256 + EDGE - r8;
      if (lo > hi) lo = hi = W * 128;
      if (st.x[i] < lo) {
        if (last) st.sq[i] += lo - st.x[i];
        st.x[i] = lo;
      } else if (st.x[i] > hi) {
        if (last) st.sq[i] += st.x[i] - hi;
        st.x[i] = hi;
      }
      lo = r8 - EDGE;
      hi = H * 256 + EDGE - r8;
      if (lo > hi) lo = hi = H * 128;
      if (st.y[i] < lo) {
        if (last) st.sq[i] += lo - st.y[i];
        st.y[i] = lo;
      } else if (st.y[i] > hi) {
        if (last) st.sq[i] += st.y[i] - hi;
        st.y[i] = hi;
      }
    }
  }
  // the most squeezed disc, by overlap over its radius
  let live = 0;
  let worst = -1;
  let wv = 0;
  for (let i = 0; i < st.n; i++) {
    if (st.pop[i]) continue;
    live++;
    if (st.r[i] < 4096) continue;
    const v = st.sq[i];
    if (v > wv) {
      wv = v;
      worst = i;
    }
  }
  st.cool -= us;
  if (worst >= 0 && st.cool <= 0 && (wv > st.hold || live > st.target)) {
    burst(st, worst);
    st.cool = 250000;
    live--;
  }
  st.spawnWait -= us;
  if (live < st.target && st.n < MAXD && st.spawnWait <= 0) {
    spawn(st);
    st.spawnWait = 90000;
  }
  for (let f = 0; f < 4; f++) if (st.fa[f] < 4000000) st.fa[f] += us;
  st.lamp1 = (st.lamp1 + Math.imul(us, 59)) >>> 0;
  st.lamp2 = (st.lamp2 + Math.imul(us, 23)) >>> 0;
  st.lamp3 = (st.lamp3 + Math.imul(us, 41)) >>> 0;
  st.lamp4 = (st.lamp4 + Math.imul(us, 17)) >>> 0;
  st.breath = (st.breath + Math.imul(us, 116)) >>> 0;
}

export function setup(params) {
  params.st = newState();
}

const S = new Int16Array(W * H); // distance to the nearest disc edge, 1/16 LED
const OPEN = new Int32Array(BW * BH);
const IB = new Int32Array(BW * BH); // light in each block, 256 nominal
const IR = new Int32Array(BW);
const WB = new Uint8Array(BW * BH); // the lamp's warmth in each block, 0 to 240
const WR = new Int32Array(BW);

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  const k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
  st.hold = 64 + (((k1 + 4096) * 704) >> 13); // squeeze a disc takes, 1/4 LED to 3 LED of overlap
  const k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  // 10 to 40 discs, 28 at the opening: nine a step below it, six above
  st.target = k2 <= 8192 ? 10 + (((k2 * 9 + 2048) / 4096) | 0) : 28 + ((((k2 - 8192) * 6 + 2048) / 4096) | 0);
  // the mean radius that would fill the sheet at this count, and a cap past it, so the discs always jam
  const mean = isqrt((199491584 / st.target) | 0); // 1/256 LED, sqrt(0.83 of the sheet's 80 x 144 LED / pi n)
  st.cap = ((mean * (9830 - ((k4 * 4506) >> 12))) >> 12) << 4; // 2.4 of the mean at Order 0, 1.3 at 1
  if (st.cap > CAP12) st.cap = CAP12;
  st.stick = k3;
  st.order = k4;
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    for (let k = 0; k < 900; k++) step(st, 33333);
  }
  step(st, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  S.fill(M4);
  // stamp each disc's distance field inside its circle of reach
  for (let i = 0; i < st.n; i++) {
    const cx = st.x[i] >> 4;
    const cy = st.y[i] >> 4;
    const r4 = st.r[i] >> 8;
    const reach = r4 + M4;
    let y0 = (cy - reach) >> 4;
    let y1 = (cy + reach) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (let py = y0; py <= y1; py++) {
      const dy = py * 16 + 8 - cy;
      let h2 = reach * reach - dy * dy;
      if (h2 < 0) continue;
      h2 >>= 7;
      const hw = SQ[h2 > 2047 ? 2047 : h2];
      let x0 = (cx - hw) >> 4;
      let x1 = (cx + hw) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const dy2 = dy * dy;
      // deep inside the disc (3 LED in from its edge) nothing shows: fill it without measuring
      let xi0 = x1 + 1;
      let xi1 = x1;
      if (r4 >= 80) {
        const ri = r4 - 48;
        const hi2 = ri * ri - dy2;
        if (hi2 > 0) {
          const hwi = SQ[hi2 >> 7];
          xi0 = (cx - hwi + 7) >> 4;
          xi1 = (cx + hwi - 8) >> 4;
          if (xi0 < x0) xi0 = x0;
          if (xi1 > x1) xi1 = x1;
          if (xi1 < xi0) {
            xi0 = x1 + 1;
            xi1 = x1;
          }
        }
      }
      let o = py * W + x0;
      for (let px = x0; px <= x1; px++, o++) {
        if (px === xi0) {
          for (; px <= xi1; px++, o++) S[o] = -48;
          if (px > x1) break;
        }
        if (S[o] <= -40) continue; // already deep in another disc: nothing here shows
        const dx = px * 16 + 8 - cx;
        let k = (dx * dx + dy2 + 64) >> 7;
        if (k > 2047) k = 2047;
        const s = SQ[k] - r4;
        if (s < S[o]) S[o] = s;
      }
    }
  }
  // how much way out each block gives the light: open area, weighted by how near a shore it is
  OPEN.fill(0);
  for (let y = 0; y < H; y++) {
    const row = (y >> 2) * BW;
    for (let x = 0; x < W; x++) OPEN[row + (x >> 2)] += OPT[S[y * W + x] + GOFF];
  }
  // the lamp under the sheet wanders on four slow clocks
  const lx = 128 + ((wave(st.lamp1 >>> 16) * 26) >> 14) * 4 + ((wave(st.lamp2 >>> 16) * 8) >> 14) * 4; // 1/4 LED
  const ly = 256 + ((wave(st.lamp3 >>> 16) * 44) >> 14) * 4 + ((wave(st.lamp4 >>> 16) * 14) >> 14) * 4;
  for (let by = 0; by < BH; by++)
    for (let bx = 0; bx < BW; bx++) {
      const dx = (bx * 16 + 8 - lx) >> 2;
      const dy = (by * 16 + 8 - ly) >> 2;
      let t = 256 - (((dx * dx + dy * dy) * 256) / 8100 | 0);
      if (t < 0) t = 0;
      const lamp = 90 + ((((t * t) >> 8) * 166) >> 8); // of 256
      let op = OPEN[by * BW + bx];
      if (op < 40) op = 40;
      let v = ((lamp * 1280) / op) | 0; // 320 in an open lamp-lit block
      if (v > 8000) v = 8000;
      IB[by * BW + bx] = v;
      const w1 = (t * t) >> 8;
      WB[by * BW + bx] = (((w1 * w1) >> 8) * 240) >> 8;
    }
  // floods: a ring of released light running out from each hole
  for (let f = 0; f < 4; f++) {
    const age = st.fa[f];
    if (age >= 2000000) continue;
    const front = (age * 201) >> 20; // 1/16 block: 12 blocks a second
    const fade = 256 - ((age * 256) / 2000000 | 0);
    const amp = (st.fe[f] * ((fade * fade) >> 8)) >> 8;
    const out2 = (front + 48) * (front + 48);
    for (let by = 0; by < BH; by++) {
      const dy = by - st.fy[f];
      if ((dy * dy) << 8 >= out2) continue;
      for (let bx = 0; bx < BW; bx++) {
        const dx = bx - st.fx[f];
        const q = dx * dx + dy * dy;
        const d2 = q << 8;
        if (d2 >= out2) continue;
        const k = DQ[q] - front;
        let w = 40; // what the ring leaves behind it
        if (k > -48) {
          w = RINGT[k < 0 ? -k : k];
          if (k < 0 && w < 40) w = 40;
        }
        IB[by * BW + bx] += (amp * w) >> 8;
      }
    }
  }
  // shade: the block light, smoothed between block centres, through the gaps and onto the rims
  for (let y = 0; y < H; y++) {
    let t = 64 * y - 96;
    let by0 = t >> 8;
    let fy = t & 255;
    if (by0 < 0) {
      by0 = 0;
      fy = 0;
    } else if (by0 > BH - 2) {
      by0 = BH - 2;
      fy = 255;
    }
    for (let bx = 0; bx < BW; bx++) {
      IR[bx] = (IB[by0 * BW + bx] * (256 - fy) + IB[(by0 + 1) * BW + bx] * fy) >> 8;
      WR[bx] = (WB[by0 * BW + bx] * (256 - fy) + WB[(by0 + 1) * BW + bx] * fy) >> 8;
    }
    for (let x = 0; x < W; x++) {
      const bx0 = BX0[x];
      const fx = FX[x];
      const I = (IR[bx0] * (256 - fx) + IR[bx0 + 1] * fx) >> 8;
      let idx = (I * GT[S[y * W + x] + GOFF]) >> 12;
      if (idx > 255) idx = 255;
      const j = ((((WR[bx0] * (256 - fx) + WR[bx0 + 1] * fx) >> 8) + 8 >> 4 << 8) + idx) * 3;
      display.setPixel(x, y, TONE[j], TONE[j + 1], TONE[j + 2]);
    }
  }
}
