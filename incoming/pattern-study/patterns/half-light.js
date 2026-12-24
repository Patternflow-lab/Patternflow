// ===== Patternflow pattern =====
// Title:   Half-Light
// Family:  shadow
// Idea:    A long soft band hangs between a wall and two lamps, and only its shadows are seen: where one lamp is hidden the wall keeps the colour of the other, so one band draws two, which sway, turn from broad to thin, and cross in a deeper dark.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 686; coloured shadows from two lamps, thrown by a band whose sway and twist are three damped wave equations along its length; each edge of a shadow is as soft as that edge of the band is far from the wall
// Round:   686
// ===============================
// @matrix 64x128
// @knobs Split=-1..1, Bends=0..4, Twist=-1..1, Away=-1..1
//
// Knob 1: Split. How far apart the two lamps stand. At -1 they are nearly one and the band throws one dark shadow; at 0 the two shadows weave; at 1 they stand wide apart.
// Knob 2: Bends. How much of the band is gathered into the panel. At 0 one long slow lean; at 2 an S; at 4 bend after bend.
// Knob 3: Twist. How the band turns along its length. At -1 it hangs flat and broad; at 0 it narrows to an edge once or twice; at 1 it is wound like a cord.
// Knob 4: Away. How far the band hangs from the wall. At -1 it all but touches, and its shadows are sharp and close together; at 1 it is near the lamps, and they are wide and soft.
// Buttons: K1 tap swings the band across; the wave runs out both ways along it and it settles in a few seconds.

const W = 64, H = 128;
const N = 144, MID = 72; // the band, in nodes, and the one at the middle of the panel
const TICK = 100000; // microseconds; the frames between two ticks are drawn between them
const FULL = 196608; // as far as a node goes, 4096 to an LED
const NG = 5; // breaths of air at once, for each of sway, depth and twist
const LAMP_A = [0x000000, 0x7a3420, 0xffb070], LAMP_B = [0x000000, 0x10306c, 0x2a74bc], DEEP = [0x000000, 0x18040e, 0x30081c];
// e to the minus z squared, z in sixteenths, Q14
const BELL = [16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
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
// a smooth curve through four neighbours, by how far past the second one, in 128ths; the four weights add to 1024
const B0 = new Int32Array(128), B1 = new Int32Array(128), B2 = new Int32Array(128), B3 = new Int32Array(128);
for (let i = 0; i < 128; i++) {
  const j = 128 - i;
  B0[i] = Math.floor((j * j * j + 6144) / 12288);
  B3[i] = Math.floor((i * i * i + 6144) / 12288);
  B1[i] = Math.floor((8388608 - 768 * i * i + 3 * i * i * i + 6144) / 12288);
  B2[i] = 1024 - B0[i] - B1[i] - B3[i];
}
const EASE = new Int32Array(257); // light coming back past an edge, Q8
for (let i = 0; i <= 256; i++) EASE[i] = (i * i * (768 - 2 * i)) >> 16;
const ROOT = new Int32Array(257); // how much longer a leaning edge is along its row, Q8, by its slope in 16ths
for (let i = 0; i <= 256; i++) { let r = 256; while (r * r < 65536 + i * i * 256) r++; ROOT[i] = r; }
const HOLD = new Int32Array(N); // how hard the air holds the band, Q16: harder near the ends, so that nothing comes back
for (let i = 0; i < N; i++) HOLD[i] = 700 + Math.max(0, 14 - Math.min(i, N - 1 - i)) * 900;
// a lamp or the dark at 0 to 255, ten bits a channel, so that three add without a carry
function pot(P, l) {
  const k = l < 128 ? 0 : 1, f = l - 128 * k;
  let c = 0;
  for (let i = 16; i >= 0; i -= 8) {
    const a = (P[k] >> i) & 255, b = (P[k + 1] >> i) & 255;
    c = c * 1024 + a + Math.trunc(((b - a) * f) / 128);
  }
  return c;
}
const TA = new Uint32Array(256), TB = new Uint32Array(256), TE = new Uint32Array(256);
for (let i = 0; i < 256; i++) TA[i] = pot(LAMP_A, i), TB[i] = pot(LAMP_B, i), TE[i] = pot(DEEP, i);

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}
const PUSH = [560, 420, 300]; // how strong the air is on sway, depth and twist
function breath(s, g, f) {
  g.n = 0;
  g.d = 110 + rnd(s, 130);
  g.at = rnd(s, N * 256);
  g.r = 1800 + rnd(s, 1800);
  g.a = (PUSH[f] * (160 + rnd(s, 160))) >> 8;
  if (rnd(s, 2)) g.a = -g.a;
}
function push(o, at, r, a) {
  const i0 = Math.max(1, (at - 3 * r) >> 8), i1 = Math.min(N - 2, (at + 3 * r) >> 8);
  for (let i = i0; i <= i1; i++) o[i] = clip(o[i] + ((a * bell(Math.min(16384, Math.floor((mag(i * 256 - at) * 4096) / r)))) >> 14), -FULL, FULL);
}
function step(s) {
  s.spin = (s.spin + 86) & 65535; // the whole band turns once in a minute and a quarter
  s.ph[0] = (s.ph[0] + 3900000) >>> 0;
  s.ph[1] = (s.ph[1] + 2700000) >>> 0;
  for (let f = 0; f < 3; f++) {
    const h = s.h[f], o = s.o[f];
    for (let i = 1; i < N - 1; i++) {
      const v = h[i], w = v - o[i];
      o[i] = clip(v + w + ((2100 * (h[i - 1] + h[i + 1] - 2 * v) - w * HOLD[i] - v * 40 + 32768) >> 16), -FULL, FULL);
    }
    o[0] = o[1], o[N - 1] = o[N - 2];
    for (const g of s.G[f]) {
      if (g.n >= g.d) breath(s, g, f);
      g.n++;
      push(o, g.at, g.r, (sin(Math.floor((g.n * 65536) / g.d)) * g.a) >> 14);
    }
    s.h[f] = o, s.o[f] = h;
  }
}
const ints = (n) => new Int32Array(n);
function newState() {
  const s = { rs: 1, acc: 0, spin: 0, ph: [0, 0], quick: 0, swing: 0, h: [ints(N), ints(N), ints(N)], o: [ints(N), ints(N), ints(N)], G: [[], [], []], V: [ints(N), ints(N), ints(N)], E: [], Z: [], AX: [ints(W), ints(W)], C: [ints(W), ints(W)], EX: ints(W) };
  for (const G of s.G) for (let g = 0; g < NG; g++) G.push({ n: 0, d: 0, at: 0, r: 0, a: 0 });
  for (let i = 0; i < 4; i++) s.E.push(ints(H + 2)), s.Z.push(ints(H + 2));
  return s;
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
    s.spin = rnd(s, 65536);
    s.ph[0] = rnd(s, 65536) * 65536, s.ph[1] = rnd(s, 65536) * 65536;
    for (let f = 0; f < 3; f++) for (const g of s.G[f]) breath(s, g, f), (g.n = rnd(s, g.d));
    for (let i = 0; i < 700; i++) step(s);
  }
  // A tap swings the middle of the band to the side it is not on, and turns it as it goes. The band runs three times as fast for it
  // and slows down again as the wave goes out.
  if (input && input.btnPressed && input.btnPressed[0]) s.swing = 5, s.quick = 512, s.way = s.h[0][MID] > 0 ? -1 : 1;
  s.acc += (clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * (256 + s.quick)) >> 8;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    if (s.quick > 0) s.quick -= (s.quick >> 5) + 1;
    if (s.swing > 0) s.swing--, push(s.h[0], MID * 256, 1700, s.way * 3600), push(s.h[2], MID * 256, 1500, s.way * 3000);
    step(s);
  }
}
export function draw(display, params) {
  const s = params.st, { E, Z, AX, C, EX, V } = s, f = Math.floor((s.acc * 32) / TICK), e = 32 - f;
  // the band between two ticks: sway and depth in 256ths of an LED, held softly inside the panel, and twist in 65536ths of a turn
  for (let k = 0; k < 3; k++) {
    const h = s.h[k], o = s.o[k], v = V[k], m = k === 0 ? 30 * 256 : 26 * 256;
    for (let i = 0; i < N; i++) {
      const a = (o[i] * e + h[i] * f) >> 9;
      v[i] = k === 2 ? a : Math.trunc((a * m) / (mag(a) + m));
    }
  }
  const per = 9000 + s.k2 * 18 + ((s.k2 * s.k2) >> 6); // nodes to an LED, Q16
  const turn = 60 + ((s.k3 + 256) * (s.k3 + 256) >> 7); // how far it turns from one node to the next
  const back = (17 * 256) + s.k4 * 13 + (s.k4 > 0 ? s.k4 * 6 : 0); // how far the band hangs from the wall
  const cast = 210 + ((s.k1 * 190) >> 8); // how far aside a lamp throws, Q8 to an LED of depth
  // where each lamp puts the two edges of the band on every row, and how far from the wall each edge is
  for (let l = 0; l < 2; l++) {
    const E1 = E[2 * l], E2 = E[2 * l + 1], Z1 = Z[2 * l], Z2 = Z[2 * l + 1], way = l ? -1 : 1, drop = (way * back * cast) >> 9;
    for (let y = 0; y < H + 2; y++) {
      const u = (MID << 16) + (((y - 65) * 256 + drop) >> 4) * (per >> 4), i = u >> 16, q = (u >> 9) & 127, b0 = B0[q], b1 = B1[q], b2 = B2[q], b3 = B3[q];
      const at = (v) => (b0 * v[i - 1] + b1 * v[i] + b2 * v[i + 1] + b3 * v[i + 2]) >> 10;
      const x = at(V[0]) + 32 * 256, z = back + ((at(V[1]) * back) >> 13), a = s.spin + at(V[2]) + (((u >> 8) - MID * 256) * turn >> 8);
      const c = (sin(a + 16384) * 11) >> 6, d = (sin(a) * 11) >> 6, z1 = Math.max(0, z - d), z2 = Math.max(0, z + d);
      const p1 = x - c + ((way * cast * (z1 - 1024)) >> 8), p2 = x + c + ((way * cast * (z2 - 1024)) >> 8);
      if (p1 <= p2) E1[y] = p1 - 330, E2[y] = p2 + 330, Z1[y] = z1, Z2[y] = z2;
      else E1[y] = p2 - 330, E2[y] = p1 + 330, Z1[y] = z2, Z2[y] = z1;
    }
  }
  const px = (sin(s.ph[0] >>> 16) * 5) >> 14, py = (sin(s.ph[1] >>> 16) * 9) >> 14;
  const pool = (d, r) => bell(Math.min(16384, Math.floor((mag(d) * 4096) / r))) >> 6; // Q8
  for (let x = 0; x < W; x++) AX[0][x] = pool(x - 20 - px, 39), AX[1][x] = pool(x - 44 - px, 39), EX[x] = pool(x - 32, 42);
  for (let y = 0; y < H; y++) {
    const ya = pool(y - 46 - py, 54), yb = pool(y - 82 - py, 54), ye = pool(y - 64, 66);
    for (let l = 0; l < 2; l++) {
      const D = C[l].fill(256);
      for (let k = 0; k < 2; k++) {
        // the shadow begins at its left edge and ends at its right one, each over its own softness
        const P = E[2 * l + k], p = P[y + 1], lean = Math.min(256, mag(P[y + 2] - P[y]) >> 5), soft = ((200 + ((Z[2 * l + k][y + 1] * 46) >> 8)) * ROOT[lean]) >> 8, inv = Math.floor(8388608 / soft); // Q16, 128 to a softness
        const x0 = Math.max(0, (p - soft) >> 8), x1 = Math.min(W, ((p + soft) >> 8) + 1);
        for (let x = x0; x < x1; x++) { const g = EASE[clip(128 + (((x * 256 + 128 - p) * inv) >> 16), 0, 256)]; D[x] += k ? g : -g; }
        for (let x = x1; x < W; x++) D[x] += k ? 256 : -256;
      }
    }
    const a = AX[0], b = AX[1], ca = C[0], cb = C[1];
    for (let x = 0; x < W; x++) {
      const c = TA[Math.min(255, (((a[x] * ya) >> 8) * clip(ca[x], 0, 256)) >> 8)] + TB[Math.min(255, (((b[x] * yb) >> 8) * clip(cb[x], 0, 256)) >> 8)] + TE[Math.min(255, (EX[x] * ye) >> 8)];
      display.setPixel(x, y, Math.min(255, c >>> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023));
    }
  }
}
