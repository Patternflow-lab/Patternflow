// ===== Patternflow pattern =====
// Title:   Half-Light
// Family:  shadow
// Idea:    Two lamps shine through one long band of silk in a dark room. Each throws it on the wall in its own colour, so one band is seen twice, in ember and in sea, and where the two cross the light burns gold.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 686; coloured shadows from two lamps, turned inside out, of a band whose sway, depth and twist are three damped wave equations along its length; each edge is as soft as that edge of the band is far from the wall
// Round:   686
// ===============================
// @matrix 64x128
// @knobs Split=-1..1, Bends=0..4, Twist=-1..1, Away=-1..1
//
// Knob 1: Split. How far apart the two lamps stand. At -1 they are nearly one and the two colours lie over each other in gold; at 0 they weave; at 1 each goes its own way.
// Knob 2: Bends. How much of the band is gathered into the panel. At 0 one long slow lean; at 2 an S; at 4 bend after bend.
// Knob 3: Twist. How the band turns along its length. At -1 it hangs broad and flat; at 0 it narrows to its edge once or twice; at 1 it is wound like a cord.
// Knob 4: Away. How far the band hangs from the wall. At -1 it all but touches and its edges are sharp; at 1 it is close to the lamps and they melt.
// Buttons: K1 tap trades light and shadow. From the middle outwards the wall lights up and the band throws two coloured shadows on it, until the next tap.

const W = 64, H = 128;
const N = 144, MID = 72; // the band, in nodes, and the one at the middle of the panel
const TICK = 200000; // microseconds; the frames between two ticks are drawn between them
const FULL = 180000; // as far as a node may go, 1024 to an LED; it comes nowhere near
const RUB = 9000; // how the band's own stuff wears its kinks out, Q16
const LEVEL = 215, SLANT = -36; // how bright the band is where the light comes through, and how much more on its near side
const WARM = 95, COOL = -110; // where both lamps come through, the warm one burns up and the cool one steps back, Q8
const PLEAT = 18841, SHEEN = 130, TWINE = 40; // soft folds run along the band: how much of FOLD lies across it, 16384 to all, how bright they are, and how fast they wander across it
const SWAP = 3200000; // microseconds a tap takes to turn the picture inside out
const NG = 5; // breaths of air at once, for each of sway, depth and twist
const BROAD = 3400, THICK = 860; // the band is flat but not thin: half its breadth and half its thickness, Q8
const FREE = 4608, REST = 3584; // how far aside a lamp may throw the band before it is held back, and how much further it can go at all, Q8
const LAMP_A = [0x000000, 0x80203c, 0xf88068, 0xffd290], LAMP_B = [0x000000, 0x0c3e4c, 0x1c889c, 0xa4ecdc], DEEP = [0x000000, 0x3a0c26, 0x701e4c, 0x701e4c];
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
const FOLD = new Int32Array(1024); // Q14, one broad fold and the narrower ones beside it, by 1024ths across
for (let i = 0; i < 1024; i++) FOLD[i] = (150 * SIN[i] + 110 * SIN[(2 * i + 180) & 1023] + 25 * SIN[(3 * i + 420) & 1023]) >> 8;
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
// a lamp or the dark at 0 to 383, ten bits a channel, so that three add without a carry
function pot(P, l) {
  const k = l >> 7, f = l - 128 * k;
  let c = 0;
  for (let i = 16; i >= 0; i -= 8) {
    const a = (P[k] >> i) & 255, b = (P[k + 1] >> i) & 255;
    c = c * 1024 + a + Math.trunc(((b - a) * f) / 128);
  }
  return c;
}
const TA = new Uint32Array(384), TB = new Uint32Array(384), TE = new Uint32Array(384);
for (let i = 0; i < 384; i++) TA[i] = pot(LAMP_A, i), TB[i] = pot(LAMP_B, i), TE[i] = pot(DEEP, i);

function root(v) {
  let r = 0;
  for (let b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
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
const PUSH = [1536, 1664, 2048]; // how strong the air is on sway, depth and twist, in 64ths of a node's unit
function breath(s, g, f) {
  g.n = 0;
  g.d = 110 + rnd(s, 130);
  g.at = rnd(s, N * 256);
  g.r = 3600 + rnd(s, 2800);
  g.a = (PUSH[f] * (160 + rnd(s, 160))) >> 8;
  if (rnd(s, 2)) g.a = -g.a;
}
function push(o, at, r, a) {
  const i0 = Math.max(1, (at - 3 * r) >> 8), i1 = Math.min(N - 2, (at + 3 * r) >> 8);
  for (let i = i0; i <= i1; i++) o[i] = clip(o[i] + ((a * bell(Math.min(16384, Math.floor((mag(i * 256 - at) * 4096) / r))) + 524288) >> 20), -FULL, FULL);
}
function step(s) {
  s.spin = (s.spin + 71) & 65535; // the whole band turns to one side and back in three minutes
  s.lead = (s.lead + 57) & 65535; // and the lamps swing about each other once in four
  s.coil = (s.coil + 151) & 65535; // it hangs in a loose coil, which goes round once in a minute and a half
  s.ph[0] = (s.ph[0] + 3900000) >>> 0;
  s.ph[1] = (s.ph[1] + 2700000) >>> 0;
  for (let f = 0; f < 3; f++) {
    const h = s.h[f], o = s.o[f];
    // each node goes on as it went, pulled by its neighbours, held by the air, and rubbed by the band's own stuff, which wears the kinks out
    for (let i = 1, wl = h[0] - o[0], w = h[1] - o[1]; i < N - 1; i++) {
      const v = h[i], wr = h[i + 1] - o[i + 1];
      o[i] = clip(v + w + ((2100 * (h[i - 1] + h[i + 1] - 2 * v) + RUB * (wl + wr - 2 * w) - w * HOLD[i] - v * 75 + 32768) >> 16), -FULL, FULL);
      wl = w, w = wr;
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
  const s = { rs: 1, acc: 0, spin: 0, lead: 0, coil: 0, ph: [0, 0], lit: 0, wall: 0, h: [ints(N), ints(N), ints(N)], o: [ints(N), ints(N), ints(N)], G: [[], [], []], V: [ints(N), ints(N), ints(N)], E: [], Z: [], AX: [ints(W), ints(W)], C: [ints(W), ints(W)], EX: ints(W), F: [ints(H + 2), ints(H + 2)], S: [ints(W), ints(W)], end: [0, 0] };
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
    s.coil = rnd(s, 65536);
    s.ph[0] = rnd(s, 65536) * 65536, s.ph[1] = rnd(s, 65536) * 65536;
    for (let f = 0; f < 3; f++) for (const g of s.G[f]) breath(s, g, f), (g.n = rnd(s, g.d));
    for (let i = 0; i < 700; i++) step(s);
    s.lead = 65536 - 16384 + rnd(s, 6000); // it opens with the warm lamp above and to the left
  }
  // A tap trades light and shadow: from the middle outwards the band lets the lamps through and the wall goes dark, or back again.
  if (input && input.btnPressed && input.btnPressed[0]) s.lit = SWAP - s.lit;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.wall = s.wall < s.lit ? Math.min(s.lit, s.wall + us) : Math.max(s.lit, s.wall - us);
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    step(s);
  }
}
export function draw(display, params) {
  const s = params.st, { E, Z, F, AX, C, EX, V } = s, f = Math.floor((s.acc * 32) / TICK), e = 32 - f;
  // the band between two ticks: sway and depth in 256ths of an LED, held softly inside the panel, and twist in 65536ths of a turn
  for (let k = 0; k < 3; k++) {
    const h = s.h[k], o = s.o[k], v = V[k], m = k === 0 ? 34 * 256 : 26 * 256;
    for (let i = 0; i < N; i++) {
      let a = (o[i] * e + h[i] * f) >> 7;
      if (k < 2) a += (sin(s.coil + i * 1250 + k * 16384) * (k ? 1700 : 6400)) >> 14;
      v[i] = a;
    }
    if (k === 2) break;
    // the bends come out wide, and three quarters of what carries the whole band to one side is taken away
    let c = 0;
    if (!k) for (let i = MID - 24; i < MID + 24; i++) c += v[i];
    c >>= 6;
    for (let i = 0; i < N; i++) {
      const a = k ? v[i] : ((v[i] - c) * 3) >> 1;
      v[i] = Math.trunc((a * m) / (mag(a) + m));
    }
  }
  const per = 9000 + s.k2 * 18 + ((s.k2 * s.k2) >> 6); // nodes to an LED, Q16
  const slack = s.k3 + 256, turn = 40 + ((slack * slack) >> 7) + (s.k3 > 0 ? s.k3 * 3 : 0); // how far it turns from one node to the next
  const face = (((sin(s.spin) * Math.min(256, slack)) >> 8) * 5) >> 2; // and which way its middle faces
  const back = 18 * 256 + s.k4 * 14 + (s.k4 > 0 ? s.k4 * 6 : 0); // how far the band hangs from the wall
  // how far a lamp throws, across and down, Q8 to an LED of depth: the lamps are opposite each other
  const cast = 205 + ((s.k1 * 190) >> 8), tip = 16384 + ((sin(s.lead) * 9000) >> 14), over = (sin(tip + 16384) * cast) >> 14, down = (sin(tip) * cast * 3) >> 15;
  const fall = Math.min(7168, (down * back) >> 8);
  // where each lamp puts the two edges of the band on every row, and how far from the wall each edge is
  for (let l = 0; l < 2; l++) {
    const E1 = E[2 * l], E2 = E[2 * l + 1], Z1 = Z[2 * l], Z2 = Z[2 * l + 1], tx = l ? -over : over, ty = l ? -fall : fall;
    for (let y = 0; y < H + 2; y++) {
      const u = (MID << 16) + (((y - 65) * 256 - ty) >> 4) * (per >> 4), i = u >> 16, q = (u >> 9) & 127, b0 = B0[q], b1 = B1[q], b2 = B2[q], b3 = B3[q];
      const at = (v) => (b0 * v[i - 1] + b1 * v[i] + b2 * v[i + 1] + b3 * v[i + 2]) >> 10;
      const z = back + ((at(V[1]) * back) >> 13), a = face + at(V[2]) + (((u >> 8) - MID * 256) * turn >> 8);
      const c = sin(a + 16384), d = sin(a);
      // the band cut across is an oval; what it hides from the lamp ends where the lamp's light grazes it
      const p = (BROAD * (c + ((d * tx) >> 8))) >> 14, r = (THICK * (((c * tx) >> 8) - d)) >> 14, half = Math.max(1, root(p * p + r * r));
      const lean = Math.trunc((((BROAD * d) >> 14) * p + ((THICK * c) >> 14) * r) / half), sway = at(V[0]) + ((tx * z) >> 8), o = mag(sway) - FREE;
      const aside = o > 0 ? FREE + Math.trunc((o * REST) / (o + REST)) : mag(sway), x = 32 * 256 + (sway < 0 ? -aside : aside);
      F[l][y] = ((u * TWINE) >> 16) + (s.coil >> 6), E1[y] = x - half, E2[y] = x + half, Z1[y] = Math.max(0, z - lean), Z2[y] = Math.max(0, z + lean);
    }
  }
  const ox = (sin(tip + 16384) * 18) >> 14, oy = (sin(tip) * 30) >> 14, px = 32 + ((sin(s.ph[0] >>> 16) * 9) >> 14), py = 64 + ((sin(s.ph[1] >>> 16) * 18) >> 14);
  const pool = (d, r) => bell(Math.min(16384, Math.floor((mag(d) * 4096) / r))) >> 6; // Q8
  const far = (v, m) => 256 - (((256 - v) * (165 + ((m * 91) >> 8))) >> 8); // in the dark the light runs further along the band
  for (let x = 0; x < W; x++) AX[0][x] = pool(x - px + ox, 42), AX[1][x] = pool(x - px - ox, 44), EX[x] = pool(x - 32, 60);
  for (let y = 0; y < H; y++) {
    // how far this row has gone from light in the dark (0) to shadow on a lit wall (256): the middle first
    const m = EASE[clip(Math.floor(s.wall / 6250) - mag(y - 64) * 4, 0, 256)];
    const ya = far(pool(y - py + oy, 70), m), yb = far(pool(y - py - oy, 80), m), ye = (pool(y - 64, 100) * m) >> 8;
    for (let l = 0; l < 2; l++) {
      const D = C[l].fill(256), S = s.S[l];
      // where the band lets the light through, the side of it nearer the wall, which is the sharp one, is the brighter
      const e1 = E[2 * l][y + 1], e2 = E[2 * l + 1][y + 1], z1 = Z[2 * l][y + 1], z2 = Z[2 * l + 1][y + 1], wide = Math.max(16, (e2 - e1) >> 4);
      const g = Math.trunc((clip(z2 - z1, -4600, 4600) * SLANT) / wide), t = Math.trunc(PLEAT / wide), deep = clip(((wide - 90) * SHEEN) >> 8, 0, SHEEN); // Q8 of a 256th and Q4 of a 1024th of a turn, to a 16th of an LED
      for (let x = 0, v = (LEVEL << 8) + ((128 - ((e1 + e2) >> 1)) >> 4) * g, f = ((128 - e1) >> 4) * t + (F[l][y + 1] << 4); x < W; x++, v += 16 * g, f += 16 * t) S[x] = clip((v >> 8) + ((FOLD[(f >> 4) & 1023] * deep) >> 14), 50, 384);
      for (let k = 0; k < 2; k++) {
        // the shadow begins at its left edge and ends at its right one, each over its own softness
        const P = E[2 * l + k], p = P[y + 1], lean = Math.min(256, mag(P[y + 2] - P[y]) >> 5), soft = ((260 + ((Z[2 * l + k][y + 1] * 34) >> 8)) * ROOT[lean]) >> 8, inv = Math.floor(8388608 / soft); // Q16, 128 to a softness
        const x1 = clip(((p + soft) >> 8) + 1, 0, W);
        for (let x = Math.max(0, (p - soft) >> 8); x < x1; x++) { const g = EASE[clip(128 + (((x * 256 + 128 - p) * inv) >> 16), 0, 256)]; D[x] += k ? g : -g; }
        s.end[k] = x1;
      }
      for (let x = s.end[0]; x < s.end[1]; x++) D[x] -= 256;
      for (let x = s.end[1]; x < s.end[0]; x++) D[x] += 256;
    }
    const a = AX[0], b = AX[1], ca = C[0], cb = C[1], sa = s.S[0], sb = s.S[1];
    for (let x = 0; x < W; x++) {
      const ha = 256 - clip(ca[x], 0, 256), hb = 256 - clip(cb[x], 0, 256); // how much of each lamp the band meets
      const ga = (ha * sa[x]) >> 8, gb = (hb * sb[x]) >> 8, va = ga + (((256 - ha - ga) * m) >> 8), vb = gb + (((256 - hb - gb) * m) >> 8);
      const hot = (((ha * hb) >> 8) * (256 - m)) >> 8, wa = (va * (256 + ((hot * WARM) >> 8))) >> 8, wb = (vb * (256 + ((hot * COOL) >> 8))) >> 8;
      let c = TA[Math.min(383, (((a[x] * ya) >> 8) * wa) >> 8)] + TB[Math.min(383, (((b[x] * yb) >> 8) * wb) >> 8)];
      if (m && ha && hb) c += TE[Math.min(383, (((EX[x] * ye) >> 8) * ((ha * hb) >> 8)) >> 8)];
      display.setPixel(x, y, Math.min(255, c >>> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023));
    }
  }
}
