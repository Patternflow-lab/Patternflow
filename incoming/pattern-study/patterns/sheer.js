// ===== Patternflow pattern =====
// Title:   Sheer
// Family:  light
// Idea:    One sheer sheet of light, joined end to end into a ring, floats in the dark, draws itself out tall and lets itself go round again, amber along one edge and violet along the other, and wherever it folds over itself or the two edges cross, the light adds up to rose and burns white.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 680; the cloth is a damped wave equation with a pull back to rest (Klein-Gordon) on 40 threads by 32 rows closed into a ring, and its brightness is the caustic of a projected sheet, the light each strip carries over the width it covers
// Round:   680
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Stir=0..4, Braid=-1..1, Gather=-1..1
//
// Knob 1: Folds. How often the sheet is pleated across. At -1 it is one open wave; at 0 a fold and a half; at 1 three tight pleats, each with its own bright edges.
// Knob 2: Stir. How far the air moves it. At 0 the ring only turns, slow and even; at 2 it swells and leans; at 4 it billows out of round.
// Knob 3: Braid. How the sheet is wound on its way round. At -1 it lies unwound, a violet ring round an amber one or the other way about; at 0 the two edges change places on opposite sides; at 1 they are plaited three times over.
// Knob 4: Gather. How it is held. At -1 it is drawn into one thin bright thread; at 0 it is let go; at 1 it is tied at the bottom and full at the top.
// Buttons: K1 tap springs the two edges apart into an amber loop and a violet one; they hang there for a second and swing back into one.

const W = 64, H = 128;
const T = 40, R = 32; // threads across the sheet, rows round the ring
const A2 = 80; // rays drawn round the ring
const TICK = 16667; // microseconds, 60 ticks a second
const NG = 8; // breaths of air at once
const WARM = [0x000000, 0x2e1807, 0x7a4a12, 0xcc8f34, 0xf4c97a, 0xffeec4];
const COOL = [0x000000, 0x1a1238, 0x46347e, 0x7a64bc, 0xaa9cdc, 0xd6cdf2];
// e to the minus z squared, z in sixteenths, Q14
const BELL = [16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
// the bell at z in Q12
const bell = (z) => (z >= 16384 ? 0 : BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8));

// Where a ray points, in 65536ths of a turn, how near it is to the bottom of the ring, Q14, and what a step from the ray before it
// to the ray after it is worth. The rays stand closer above and below, where a tall ring bends.
const AT = new Int32Array(A2 + 1), TIE = new Int32Array(A2), PER = new Int32Array(A2);
for (let y = 0; y <= A2; y++) AT[y] = Math.floor((y * 4096) / 5) + ((sin(Math.floor((y * 8192) / 5)) * 1669) >> 14);
for (let y = 0; y < A2; y++) TIE[y] = (16384 + sin(AT[y])) >> 1, PER[y] = Math.floor(667520 / (AT[y + 1] - (y ? AT[y - 1] : AT[A2 - 1] - 65536)));
const RCP = new Int32Array(1024); // one over a width in 256ths of an LED, Q12 of an LED
for (let i = 0; i < 1024; i++) RCP[i] = Math.floor(1048576 / Math.max(i, 77)); // no strip is thinner than 0.3 of an LED
// How bright a thickness of light is drawn: the logarithm of it, so one layer is seen and ten do not burn out.
const NL = 512; // to eight layers, in 64ths
const HOT = new Int32Array(NL), COLD = new Int32Array(NL);
(function () {
  const pot = (P, l) => {
    const k = Math.min(4, Math.floor(l / 204)), f = l - 204 * k;
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255;
      c |= (a + (((b - a) * f / 204) | 0)) << s;
    }
    return c;
  };
  let p = 1048576, l = 0;
  for (let i = 0; i < NL; i++) {
    while (l < 1020 && p - 1048576 <= i * 24576) p = Math.floor((p * 65708) / 65536), l++;
    HOT[i] = pot(WARM, i ? l : 0);
    COLD[i] = pot(COOL, i ? l : 0);
  }
})();
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// Where each LED looks on the unrolled ring. One quarter of the panel is kept, the other three are its mirrors. In one word:
// the ray it lies past, how far it is from the middle in eighths of a step, how far past the ray in eighths, its row and its
// column. Sorted, so that the LEDs past one ray stand together, the nearest to the middle first. A step is two thirds of an LED.
const MAP = [];
const past = (q) => AT[q >> 3] + (((AT[(q >> 3) + 1] - AT[q >> 3]) * (q & 7)) >> 3); // the angle q eighths of a ray round
for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
  const dx = 2 * x + 1, dy = 2 * y + 1;
  let q = 0;
  for (let b = 128; b; b >>= 1) if (q + b < 160 && dx * sin(past(q + b)) <= dy * sin(16384 - past(q + b))) q += b;
  MAP.push(((q >> 3) << 24) | (root(36 * (dx * dx + dy * dy)) << 14) | ((q & 7) << 11) | (y << 5) | x);
}
MAP.sort((a, b) => a - b);
const FIRST = new Int32Array(21); // where the LEDs past each ray begin
for (let i = 0; i < 2048; i++) FIRST[(MAP[i] >> 24) + 1] = i + 1;
// how much of the light of each strip is warm and how much cool, Q8; the two free edges thin out
const WW = new Int32Array(T), WC = new Int32Array(T);
for (let i = 0; i < T - 1; i++) {
  const c = clip(Math.floor((i * 512) / 38) - 128, 0, 256), q = (c * c * (768 - 2 * c)) >> 16, e = Math.min(4, i + 1, T - 1 - i) * 77;
  WW[i] = ((256 - q) * e) >> 8;
  WC[i] = (q * e) >> 8;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}

function newState() {
  const s = { x: new Int32Array(T * R), o: new Int32Array(T * R), G: [], S: new Int32Array(T), A: new Int32Array(W + 2), B: new Int32Array(W + 2), P: new Uint32Array(A2 * 64), RHO: new Int32Array(A2 + 1), LO: new Int32Array(A2 + 1), HI: new Int32Array(A2 + 1), ph: new Uint32Array(11), rs: 1, acc: 0, next: 0, folds: -999, k1: 0, k2: 512, k3: 0, k4: 0, lean: 15000, braid: 1500 };
  for (let g = 0; g < NG; g++) s.G.push({ n: 0, d: 0, rate: 0, amp: 0, gy: new Int32Array(R), m: new Int32Array(T) });
  return s;
}
// A breath of air: so many ticks long, centred on a row, so wide, so strong, pushing the threads in one of three shapes.
// One of no width is all the way round, and pushes each row the way it already lies, so it always opens.
function breath(s, d, row, wide, push, n, side, skew) {
  let b = s.G[0];
  for (const g of s.G) if (g.d - g.n < b.d - b.n) b = g; // the one that has least left to blow
  b.n = 0;
  b.d = d;
  b.rate = Math.floor(8388608 / d);
  b.amp = Math.floor((push * 34953) / (16 * d));
  for (let y = 0; y < R; y++) {
    const dy = ((y * 256 - row + 12288) & 8191) - 4096; // the short way round
    b.gy[y] = wide ? bell(Math.min(16384, Math.floor(((dy < 0 ? -dy : dy) * 4096) / wide))) : sin(facing(s, y * 2048) + 16384);
  }
  for (let i = 0; i < T; i++) {
    const u = 2 * i - 39, v = sin(u * 420 * (1 + n)) + ((skew * sin(u * (630 * n + 504) + 16384)) >> 8);
    b.m[i] = side ? v : -v;
  }
}
// which way the sheet faces at a place on the ring, both in 65536ths of a turn: it turns as a whole, and leans over once and three times on the way round
const facing = (s, at) => (s.ph[0] >>> 16) + ((sin(s.ph[1] >>> 16) * 5215) >> 14) + ((sin((s.ph[2] >>> 16) + at) * s.lean) >> 14) + ((sin((s.ph[3] >>> 16) + 3 * at) * s.braid) >> 14);
const FAR = 180 * 65536;
function step(s) {
  const { x, o, ph } = s;
  ph[0] += 370269, ph[1] += 614647, ph[2] += 962701, ph[3] -= 1407025, ph[4] += 1258917, ph[5] += 814593, ph[6] += 518377, ph[7] += 392492, ph[8] += 1301505, ph[9] += 1108378, ph[10] -= 1342177;
  if (--s.next <= 0) {
    const d = 180 + rnd(s, 121), row = rnd(s, 8192), wide = 768 + rnd(s, 896), push = 168 + rnd(s, 137);
    breath(s, d, row, wide, push, 1 + rnd(s, 3), rnd(s, 2), rnd(s, 230));
    s.next = 90 + rnd(s, 106);
  }
  // the wave down the sheet, the pull of one thread on the next, the pull back to rest and the drag of the air
  for (let y = 0, c = 0; y < R; y++) {
    const up = y ? -T : (R - 1) * T, dn = y < R - 1 ? T : (1 - R) * T;
    for (let i = 0; i < T; i++, c++) {
      const v = x[c], w = v - o[c];
      o[c] = clip(v + w + ((192 * (x[c + up] + x[c + dn] - 2 * v) + 113 * (x[i ? c - 1 : c] + x[i < T - 1 ? c + 1 : c] - 2 * v) - 14 * v - 459 * w) >> 16), -FAR, FAR);
    }
  }
  for (const g of s.G) {
    if (g.n >= g.d) continue;
    g.n++;
    const e = sin((g.n * g.rate) >> 8), a = (g.amp * ((e * e) >> 14)) >> 14;
    for (let y = 0; y < R; y++) {
      const f = (a * g.gy[y]) >> 14;
      if (f) for (let i = 0, c = y * T; i < T; i++, c++) o[c] += (f * g.m[i]) >> 18;
    }
  }
  s.x = o;
  s.o = x;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.lean = s.k3 < 0 ? 15000 + ((s.k3 * 15000) >> 8) : 15000;
  s.braid = 1500 + ((s.k3 * (s.k3 < 0 ? 1500 : 9500)) >> 8);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 11; i++) s.ph[i] = rnd(s, 65536) << 16;
    for (let i = 0; i < 480; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    breath(s, 33, 0, 0, 480, 1, 1, 90);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { x, S, A, B, P, RHO, LO, HI, ph } = s;
  if (s.k1 !== s.folds) {
    s.folds = s.k1;
    const f = 384 + ((s.k1 * 330) >> 8), deep = 2304 + ((s.k1 * 512) >> 8); // how many half waves of pleat, Q8, and how deep they are
    for (let i = 0; i < T; i++) S[i] = (sin(((2 * i - 39) * f * 840) >> 8) * deep) >> 14;
  }
  const air = 12 + ((s.k2 * s.k2 * 40) >> 16);
  const hold = s.k4 > 24 ? s.k4 - 24 : s.k4 < -24 ? s.k4 + 24 : 0;
  // slow things besides the turning: how wide the sheet stands, which way the ring leans, and a light gliding round it
  const wide = 12200 + ((sin(ph[6] >>> 16) * 1800) >> 14), lean = ((500 + ((sin(ph[7] >>> 16) * 400) >> 14)) * ((s.k2 * s.k2) >> 10)) >> 8, lamp = ph[5] >>> 16;
  // and the ring itself, drawn out from nearly a circle to a tall loop and back, tipping a little to either side: how far its middle line
  // is from the middle of the panel on each ray, in 256ths of a step
  const wd = 5220 + ((sin(ph[9] >>> 16) * 380) >> 14), ht = 9100 + ((sin(ph[8] >>> 16) * 2300) >> 14), tip = (sin(ph[10] >>> 16) * 2000) >> 14;
  // A tall ring is long at its ends and short at its waist, so the cloth is laid along it by length, not by angle, or the waist
  // would crowd: the angle on the circle the ring was drawn out from, to two terms.
  const skew = Math.floor(((ht - wd) * 10430) / (ht + wd)), skew2 = Math.floor((skew * skew) / 20860);
  for (let y = 0; y < A2; y++) {
    const c = (sin(AT[y] - tip + 16384) * ht) >> 14, d = (sin(AT[y] - tip) * wd) >> 14;
    RHO[y] = ((Math.floor((wd * ht) / root(c * c + d * d)) * 3) >> 1) + ((sin((ph[4] >>> 16) + AT[y]) * lean) >> 14);
  }
  RHO[A2] = RHO[0];
  for (let y = 0; y < A2; y++) {
    // the way the sheet faces on this ray and how far it is let out, farther where the ray crosses the ring at a slant
    const t2 = 2 * (AT[y] - tip), at = (AT[y] + 65536 - ((sin(t2) * skew) >> 14) + ((sin(2 * t2) * skew2) >> 14)) & 65535;
    const a = facing(s, at), rho = RHO[y], slant = ((RHO[y + 1] - RHO[y ? y - 1 : A2 - 1]) * PER[y]) >> 6;
    const full = Math.floor((wide * root(rho * rho + slant * slant)) / rho);
    const open = (full * (256 - ((((hold < 0 ? -hold << 14 : hold * TIE[y]) >> 8) * 226) >> 14))) >> 8;
    const cs = (sin(a + 16384) * open) >> 14, sn = (sin(a) * open) >> 14, am = (air * open) >> 14;
    const row = at >> 11, r = row * T, on = row < R - 1 ? T : (1 - R) * T, f = (at >> 7) & 15;
    // Each strip between two threads lays its light evenly over the width it covers. Only the jump in light at each thread is
    // written down, the strip it begins less the strip it ends; the running sum along the row fills in the rest, so a wide
    // strip costs what a narrow one does, and the sum is exact.
    let lo = W << 8, hi = 0, last = 0, h0 = 0, c0 = 0;
    for (let i = 0; i <= T; i++) {
      let v = 0, h = 0, c = 0;
      if (i < T) {
        v = 8192 + (((2 * i - 39) * 112 * cs + S[i] * sn) >> 14) + ((((x[r + i] * (16 - f) + x[r + on + i] * f) >> 10) * am) >> 10);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        if (i) {
          const w = v - last, n = w < 0 ? -w : w, d = n < 1024 ? RCP[n] : n < 65536 ? RCP[n >> 6] >> 6 : 0;
          h = (d * WW[i - 1]) >> 8, c = (d * WC[i - 1]) >> 8;
          if (w < 0) h = -h, c = -c;
        }
      }
      if (i && last < W << 8) {
        const at = last < 0 ? 0 : last, k = at >> 8, f = at & 255, jh = h - h0, jc = c - c0;
        A[k] += jh * (256 - f), A[k + 1] += jh * f;
        B[k] += jc * (256 - f), B[k + 1] += jc * f;
      }
      last = v, h0 = h, c0 = c;
    }
    const from = clip((lo >> 8) - 2, 0, W), upto = clip((hi >> 8) + 2, -1, W - 1), far = ((AT[y] - lamp + 98304) & 65535) - 32768;
    const e = 184 + ((bell(Math.min(16384, (far < 0 ? -far : far) >> 1)) * 164) >> 14);
    const to = y * 64;
    LO[y] = from, HI[y] = upto;
    const thin = Math.floor((e * 65536) / rho); // the same light is spread thinner the farther out it lies
    for (let i = 0; i < from; i++) P[to + i] = 0;
    for (let i = upto + 1; i < W; i++) P[to + i] = 0;
    let a0 = 0, a1 = 0, a2 = A[from], b0 = 0, b1 = 0, b2 = B[from];
    A[from] = B[from] = 0;
    for (let i = from; i <= upto; i++) {
      a0 = a1, a1 = a2, a2 += A[i + 1], b0 = b1, b1 = b2, b2 += B[i + 1];
      A[i + 1] = B[i + 1] = 0;
      const g = clip(e - (((i - 32) * thin) >> 8), e >> 1, (e * 3) >> 1), h = Math.min(NL - 1, (((a0 + 2 * a1 + a2) >> 10) * g) >> 14), c = Math.min(NL - 1, (((b0 + 2 * b1 + b2) >> 10) * g) >> 14);
      P[to + i] = h + c * 65536;
    }
  }
  LO[A2] = LO[0], HI[A2] = HI[0];
  // and the ring laid on the panel: past each ray, only the LEDs the sheet can reach, both colours in one sum
  for (let k = 0; k < A2; k++) {
    const f = Math.floor(k / 20), back = f & 1, j = back ? 20 * f + 19 - k : k - 20 * f, p = k * 64, n = k < A2 - 1 ? p + 64 : 0;
    const r0 = RHO[k], dr = RHO[k + 1] - r0;
    const near = ((Math.min(r0, r0 + dr) - 8192) >> 5) + Math.min(LO[k], LO[k + 1]) * 8 - 8, most = ((Math.max(r0, r0 + dr) - 8192) >> 5) + Math.max(HI[k], HI[k + 1]) * 8 + 16;
    for (let i = FIRST[j]; i < FIRST[j + 1]; i++) {
      const m = MAP[i], r = (m >> 14) & 1023;
      if (r < near) continue;
      if (r > most) break;
      const v = back ? 15 - ((m >> 10) & 14) : ((m >> 10) & 14) + 1, at = r * 32 + 8192 - r0 - ((dr * v) >> 4);
      if (at < 0 || at >= 16128) continue;
      const u = (at >> 5) & 7, o = at >> 8, x = m & 31, y = (m >> 5) & 63;
      const t = (P[p + o] * (8 - u) + P[p + o + 1] * u) * (16 - v) + (P[n + o] * (8 - u) + P[n + o + 1] * u) * v;
      const h = HOT[(t & 65535) >> 7], c = COLD[t >>> 23];
      if (h | c) display.setPixel(f === 0 || f === 3 ? 32 + x : 31 - x, f < 2 ? 64 + y : 63 - y, Math.min(255, (h >> 16) + (c >> 16)), Math.min(255, ((h >> 8) & 255) + ((c >> 8) & 255)), Math.min(255, (h & 255) + (c & 255)));
    }
  }
}
