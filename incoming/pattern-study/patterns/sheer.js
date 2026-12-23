// ===== Patternflow pattern =====
// Title:   Sheer
// Family:  light
// Idea:    One sheer sheet of light hangs in the dark and never stops breathing, amber at one edge and violet at the other, and wherever it folds over itself or the two edges cross, the light adds up to rose and burns white at the knots.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 680; the cloth is a damped wave equation with a pull back to rest (Klein-Gordon) on 48 threads by 65 rows, and its brightness is the caustic of a projected sheet, the light each strip carries over the width it covers
// Round:   680
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Stir=0..4, Twist=-1..1, Gather=-1..1
//
// Knob 1: Folds. How often the sheet is pleated across. At -1 it is one open wave; at 0 a fold and a half; at 1 three tight pleats, each with its own bright edges.
// Knob 2: Stir. How far the air moves it. At 0 the sheet only turns, slow and smooth; at 2 it swells and crosses itself; at 4 it billows from side to side.
// Knob 3: Twist. How the sheet is wound from top to bottom. At 0 it hangs and turns by itself; toward -1 and 1 it is wrung one way or the other into a chain of crossings.
// Knob 4: Gather. Where it is held. At -1 it is drawn in at the waist to one bright knot; at 0 it is let go; at 1 it is tied at both ends and full in the middle.
// Buttons: K1 tap blows the sheet open from the middle; it opens like petals, the edges flare, and in three or four seconds it has folded back.

const W = 64, H = 128;
const T = 48, R = 65; // threads across the sheet, rows down it, a row every two LEDs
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

const EDGE = new Int32Array(H); // the sheet fades out at both ends, Q8
const WAIST = new Int32Array(H), SPIN = new Int32Array(H); // Q14
for (let y = 0; y < H; y++) {
  const a = Math.min(256, Math.floor(((y + 4) * 256) / 34)), b = Math.min(256, Math.floor(((132 - y) * 256) / 36));
  EDGE[y] = (((a * a * (768 - 2 * a)) >> 16) * ((b * b * (768 - 2 * b)) >> 16)) >> 8;
  const d = y < 64 ? 64 - y : y - 64;
  WAIST[y] = bell(d * 143);
  SPIN[y] = d * d * 4;
}
const RCP = new Int32Array(1024); // one over a width in 256ths of an LED, Q12 of an LED
for (let i = 0; i < 1024; i++) RCP[i] = Math.floor(1048576 / Math.max(i, 77)); // no strip is thinner than 0.3 of an LED
// How bright a thickness of light is drawn: the logarithm of it, so one layer is seen and ten do not burn out.
const NL = 640; // to ten layers, in 64ths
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
// how much of the light of each strip is warm and how much cool, Q8; the two free edges thin out
const WW = new Int32Array(T), WC = new Int32Array(T);
for (let i = 0; i < T - 1; i++) {
  const c = clip(Math.floor((i * 512) / 46) - 128, 0, 256), q = (c * c * (768 - 2 * c)) >> 16, e = Math.min(4, i + 1, T - 1 - i) * 64;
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
  const s = { x: new Int32Array(T * R), o: new Int32Array(T * R), G: [], S: new Int32Array(T), A: new Int32Array(W + 2), B: new Int32Array(W + 2), ph: new Uint32Array(8), rs: 1, acc: 0, next: 0, folds: -999, k1: 0, k2: 512, k3: 0, k4: 0 };
  for (let g = 0; g < NG; g++) s.G.push({ n: 0, d: 0, rate: 0, amp: 0, gy: new Int32Array(R), m: new Int32Array(T) });
  return s;
}
// A breath of air: so many ticks long, centred on a row, so wide, so strong, pushing the threads in one of three shapes.
function breath(s, d, row, wide, push, n, side, skew) {
  let b = s.G[0];
  for (const g of s.G) if (g.d - g.n < b.d - b.n) b = g; // the one that has least left to blow
  b.n = 0;
  b.d = d;
  b.rate = Math.floor(8388608 / d);
  b.amp = Math.floor((push * 34953) / (16 * d));
  for (let y = 0; y < R; y++) {
    const dy = y * 256 - row;
    b.gy[y] = bell(Math.min(16384, Math.floor(((dy < 0 ? -dy : dy) * 4096) / wide)));
  }
  for (let i = 0; i < T; i++) {
    const u = 2 * i - 47, v = sin(u * 349 * (1 + n)) + ((skew * sin(u * (523 * n + 418) + 16384)) >> 8);
    b.m[i] = side ? v : -v;
  }
}
// which way the sheet faces on a row of the panel, in 65536ths of a turn
const facing = (s, y) => (s.ph[0] >>> 16) + ((sin(s.ph[1] >>> 16) * 5215) >> 14) + ((s.k3 * 313 * (y - 64)) >> 8) + ((sin((s.ph[2] >>> 16) + y * 384) * 15000) >> 14) + ((sin((s.ph[3] >>> 16) + y * 640) * 3000) >> 14);
const FAR = 180 * 65536;
function step(s) {
  const { x, o, ph } = s;
  ph[0] += 370269, ph[1] += 614647, ph[2] += 962701, ph[3] -= 1407025, ph[4] += 1258917, ph[5] += 814593, ph[6] += 518377, ph[7] += 392492;
  if (--s.next <= 0) {
    const d = 180 + rnd(s, 121), row = 1536 + rnd(s, 13312), wide = 1536 + rnd(s, 1792), push = 168 + rnd(s, 137);
    breath(s, d, row, wide, push, 1 + rnd(s, 3), rnd(s, 2), rnd(s, 230));
    s.next = 90 + rnd(s, 106);
  }
  // the wave down the sheet, the pull of one thread on the next, the pull back to rest and the drag of the air
  for (let y = 0, c = 0; y < R; y++) {
    const up = y ? -T : 0, dn = y < R - 1 ? T : 0;
    for (let i = 0; i < T; i++, c++) {
      const v = x[c], w = v - o[c];
      o[c] = clip(v + w + ((769 * (x[c + up] + x[c + dn] - 2 * v) + 164 * (x[i ? c - 1 : c] + x[i < T - 1 ? c + 1 : c] - 2 * v) - 14 * v - 459 * w) >> 16), -FAR, FAR);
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
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 8; i++) s.ph[i] = rnd(s, 65536) << 16;
    for (let i = 0; i < 480; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    const row = 7168 + rnd(s, 2048);
    breath(s, 33, row, 2304, 608, 1, sin(facing(s, row >> 7) + 16384) >= 0 ? 1 : 0, 90); // pushed the way it already lies, so it always opens
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { x, S, A, B, ph } = s;
  if (s.k1 !== s.folds) {
    s.folds = s.k1;
    const f = 384 + ((s.k1 * 330) >> 8), deep = 2304 + ((s.k1 * 512) >> 8); // how many half waves of pleat, Q8, and how deep they are
    for (let i = 0; i < T; i++) S[i] = (sin(((2 * i - 47) * f * 697) >> 8) * deep) >> 14;
  }
  const air = 12 + ((s.k2 * 118) >> 8);
  const hold = s.k4 > 24 ? s.k4 - 24 : s.k4 < -24 ? s.k4 + 24 : 0;
  // three slow things besides the turning: how wide the whole sheet stands, where it hangs, and a light gliding along it
  const wide = 15400 + ((sin(ph[6] >>> 16) * 2600) >> 14), hang = (sin(ph[7] >>> 16) * 560) >> 14, lamp = 16384 + ((sin(ph[5] >>> 16) * 13824) >> 14);
  for (let y = 0; y < H; y++) {
    // the way the sheet faces on this row, how far it is let out, and where its middle is
    const a = facing(s, y);
    const open = (wide * (256 - ((((hold < 0 ? -hold * WAIST[y] : hold * SPIN[y]) >> 8) * 226) >> 14))) >> 8;
    const cs = (sin(a + 16384) * open) >> 14, sn = (sin(a) * open) >> 14, am = (air * open) >> 14;
    const mid = 8192 + hang + ((sin((ph[4] >>> 16) + y * 167) * 768) >> 14);
    const r = (y >> 1) * T, odd = y & 1 ? T : 0;
    // Each strip between two threads lays its light evenly over the width it covers. Only the jump in light at each thread is
    // written down, the strip it begins less the strip it ends; the running sum along the row fills in the rest, so a wide
    // strip costs what a narrow one does, and the sum is exact.
    let lo = W << 8, hi = 0, last = 0, h0 = 0, c0 = 0;
    for (let i = 0; i <= T; i++) {
      let v = 0, h = 0, c = 0;
      if (i < T) {
        v = mid + (((2 * i - 47) * 93 * cs + S[i] * sn) >> 14) + ((((x[r + i] + x[r + odd + i]) >> 7) * am) >> 10);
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
    const from = clip((lo >> 8) - 2, 0, W), upto = clip((hi >> 8) + 2, -1, W - 1), far = y * 256 - lamp;
    const e = (EDGE[y] * (168 + ((bell(Math.min(16384, ((far < 0 ? -far : far) * 100) >> 8)) * 150) >> 14))) >> 8;
    for (let i = 0; i < from; i++) display.setPixel(i, y, 0, 0, 0);
    for (let i = upto + 1; i < W; i++) display.setPixel(i, y, 0, 0, 0);
    let a0 = 0, a1 = 0, a2 = A[from], b0 = 0, b1 = 0, b2 = B[from];
    A[from] = B[from] = 0;
    for (let i = from; i <= upto; i++) {
      a0 = a1, a1 = a2, a2 += A[i + 1], b0 = b1, b1 = b2, b2 += B[i + 1];
      A[i + 1] = B[i + 1] = 0;
      const h = HOT[Math.min(NL - 1, (((a0 + 2 * a1 + a2) >> 10) * e) >> 14)], c = COLD[Math.min(NL - 1, (((b0 + 2 * b1 + b2) >> 10) * e) >> 14)];
      display.setPixel(i, y, Math.min(255, (h >> 16) + (c >> 16)), Math.min(255, ((h >> 8) & 255) + ((c >> 8) & 255)), Math.min(255, (h & 255) + (c & 255)));
    }
  }
}
