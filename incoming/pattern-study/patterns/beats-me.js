// ===== Patternflow pattern =====
// Title:   Beats Me
// Family:  sim
// Fabric:  reaction
// Idea:    Night, rose and silver share the panel and each one eats the next: rose runs over night, silver over rose, night over silver. None of them can win, so wherever the three meet they wind round one another in a hook that never stops unrolling. A colour is bright at its own front and sinks behind it, so the hooks lie over one another like rolled silk, and a slow wind keeps pushing them out of place until they come undone and wind up somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 700; three kinds that beat each other in a ring, as in rock, paper, scissors (May and Leonard's equations, spread over a sheet)
// Round:   700
// ===============================
// @matrix 64x128
// @knobs Order=-1..1, Reach=0..4, Linger=-1..1, Mirror=-1..1
//
// Knob 1: Order. Who sets the beat. At 0 nobody does and the colours curl where they like; towards -1 an order comes up from the bottom edge until the whole panel marches in chevrons; towards 1 it spreads from the middle until everything is rings.
// Knob 2: Reach. How far a colour spreads before it is eaten. At 0 tight little scrolls; at 2 hooks half the panel wide; at 4 a single hook fills the panel.
// Knob 3: Linger. How long a colour lasts. At -1 it burns out right behind its front and leaves bright cords on the dark; at 0 it sinks slowly until it is eaten; at 1 it is laid down in stripes, like agate.
// Knob 4: Mirror. How the panel is folded. Towards -1 into smaller and smaller tiles, each the mirror of the next; at 0 not at all; towards 1 round the middle, into a flower of four, five, six and then eight.
// Buttons: K1 tap turns the ring round. Whoever was eating is eaten, the bright edges change sides and every hook unwinds and winds up the other way. The next tap turns it back.

const W = 64, H = 128;
const NX = 34, NY = 66, N = NX * NY; // the colours are fought out at every second LED, one node past each edge
const TICK = 33333; // microseconds, 30 ticks a second; in each every other node has its turn, as on the black squares of a chessboard and then the white
const ONE = 16384; // a node that is all one colour
const PACE = 120; // how fast one colour eats the next, Q10 a turn
const EAT = 13; // how hard the one that eats it wears a colour down, in quarters: at 16 the hooks turn for ever as they are, at 12 they fall to pieces
const WIND = 16; // how hard the wind blows, Q10 a turn
const THIN = 320; // a colour thinner than this dies out
const HOLD = 22; // how hard the order holds a node it has reached
const TOP = 60000; // how light a colour arrives, of 65535
// each colour from what is left of it when it is eaten to its own front: night, rose, silver
const ENAMEL = [
  0x02030a, 0x06142c, 0x0c3058, 0x2c80b0, 0xd8fcff,
  0x120610, 0x582040, 0xc85c80, 0xffc0b8, 0xfffcf4,
  0x0a0c1c, 0x303c68, 0x7c94bc, 0xd4e8f8, 0xffffff,
];
const COS = [11585, 13255, 14189, 15137], SINE = [11585, 9630, 8192, 6270]; // the second mirror, an eighth, a tenth, a twelfth and a sixteenth of a turn from the first
const DRIFT = [4560000, 3660000, 2960000]; // how fast the pace of the place and the wind wander, 2^32 a turn

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(257); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 128; i++) {
  const v = i * (128 - i), q = Math.floor((v * 65536) / (81920 - 4 * v));
  SIN[i] = q;
  SIN[i + 128] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
};
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const LUT = new Int32Array(768);
for (let q = 0; q < 3; q++) for (let i = 0; i < 256; i++) {
  const g = Math.min(3, i >> 6), t = i - g * 64, a = ENAMEL[q * 5 + g], b = ENAMEL[q * 5 + g + 1];
  const m = (s) => (((a >> s) & 255) * (64 - t) + ((b >> s) & 255) * t) >> 6;
  LUT[q * 256 + i] = (m(16) << 16) | (m(8) << 8) | m(0);
}

function newState() {
  return {
    A: new Int16Array(N), B: new Int16Array(N), C: new Int16Array(N), L: new Uint16Array(N), V: new Uint16Array(N), far: new Int16Array(N),
    MI: new Int16Array(W * H), MF: new Uint8Array(W * H), RX: new Int32Array(NX), WY: new Int32Array(NX), k: new Int32Array(4), ph: new Uint32Array(3), share: new Int32Array(3),
    dir: 0, turn: 0, rush: 0, acc: 0, run: 0, odd: 0, lay: 0, fold: 9999, near: 0, next: 120, sx: 0, sy: 0, zx: 0, zy: 0, sq: 0, sz: 0, st: 999,
  };
}
const rnd = () => Math.floor(Math.random() * 4294967296) >>> 0;

// a little of colour q seeps in round a node, from the middle outwards, and takes hold by itself
function seep(s, cx, cy, q, wide) {
  const { A, B, C } = s;
  for (let y = Math.max(0, cy - 4); y <= Math.min(NY - 1, cy + 4); y++) for (let x = Math.max(0, cx - 4); x <= Math.min(NX - 1, cx + 4); x++) {
    const g = Math.min(8, wide - (x - cx) * (x - cx) - (y - cy) * (y - cy)) * 3, i = y * NX + x;
    if (g <= 0) continue;
    A[i] += (((q === 0 ? ONE : 0) - A[i]) * g) >> 8;
    B[i] += (((q === 1 ? ONE : 0) - B[i]) * g) >> 8;
    C[i] += (((q === 2 ? ONE : 0) - C[i]) * g) >> 8;
  }
}
// Something new, in the darkest of eight places: the colour that eats what lies there seeps in, and two seconds later, inside it but to one side, the one that eats that. Where that breaks out a pair of hooks starts to wind.
function begin(s) {
  const h = rnd(), a = h >>> 16, e = s.dir ? 2 : 1, { share } = s;
  for (let i = 0, least = 65536; i < 8; i++) {
    const x = 5 + ((h & 255) + i * 7) % 24, y = 6 + (((h >>> 8) & 255) + i * 23) % 54, light = s.L[y * NX + x];
    if (light < least) least = light, s.sx = x, s.sy = y;
  }
  s.zx = s.sx + ((sin(a + 16384) * 3 + 8192) >> 14), s.zy = s.sy + ((sin(a) * 3 + 8192) >> 14);
  let m = s.V[s.sy * NX + s.sx] >> 8;
  if (Math.min(share[0], share[1], share[2]) < 80) m = share[0] >= share[1] ? (share[0] >= share[2] ? 0 : 2) : share[1] >= share[2] ? 1 : 2; // the one that is winning
  s.sq = (m + e) % 3, s.sz = (s.sq + e) % 3, s.st = 0;
}

function step(s) {
  const k1 = (s.k[0] + 128) >> 8, k2 = (s.k[1] + 128) >> 8, k3 = (s.k[2] + 128) >> 8, k4 = (s.k[3] + 128) >> 8, { A, B, C, L, V, far, RX, WY, ph, share } = s;
  const D = 26 + ((((((k2 * k2) >> 10) * k2) >> 10) * 112 + k2 * 88) >> 10); // how far a colour seeps in a turn, Q10
  for (let i = 0; i < 3; i++) ph[i] += DRIFT[i];
  for (let x = 0; x < NX; x++) RX[x] = sin((ph[0] >>> 16) + x * 1500) >> 8, WY[x] = (sin((ph[2] >>> 16) + x * 1700) * WIND) >> 14;
  s.run = (s.run + (s.dir ? 48592 : 560)) % 49152;
  s.lay = (s.lay + 1) % 36, s.odd ^= 1;
  const come = k1 < -8 ? (-8 - k1) * 10 : k1 > 8 ? (k1 - 8) * 3 : 0; // how far the order has come
  const back = s.dir, turn = s.turn;
  // how fast a colour goes down behind its front, faster in order and in mirrors where the fronts lie closer; what is left of it; and how light it is laid down now
  const wane = (k3 < 0 ? 52 - ((k3 * 190) >> 8) : 52 - ((k3 * 40) >> 8)) + ((Math.abs(k1) + Math.abs(k4)) >> 1), rest = k3 < 0 ? ((6000 * (256 + k3)) >> 8) : 6000;
  const fresh = TOP - (k3 > 12 && s.lay >= 18 ? (k3 - 12) * 180 : 0);
  let na = 0, nb = 0, nc = 0;
  for (let y = 0; y < NY; y++) {
    const ry = sin((ph[1] >>> 16) + y * 900), wx = (sin((ph[1] >>> 16) + y * 1100 + 9000) * WIND) >> 14, dn = y < NY - 1 ? NX : 0, upw = y ? NX : 0, sway = (y * 32) + (sin((ph[2] >>> 16) + y * 700) >> 7), rise = come - 2300 + y * 32;
    for (let x = (y + s.odd) & 1, i = y * NX + x; x < NX; x += 2, i += 2) {
      const wy = WY[x], o = x < NX - 1 ? 1 : 0, l = x ? 1 : 0, a = A[i], b = B[i], c = C[i], r = PACE + ((RX[x] * ry) >> 15);
      const ea = back ? c : b, eb = back ? a : c, ec = back ? b : a, pa = back ? b : c, pb = back ? c : a, pc = back ? a : b; // who eats each, and whom it eats
      let u = a + ((((a * (ONE - a - ((ea * EAT) >> 2) - (pa >> 3))) >> 14) * r + D * (A[i - l] + A[i + o] + A[i - upw] + A[i + dn] - 4 * a) + wx * (A[i - l] - A[i + o]) + wy * (A[i - upw] - A[i + dn]) + 512) >> 10);
      let v = b + ((((b * (ONE - b - ((eb * EAT) >> 2) - (pb >> 3))) >> 14) * r + D * (B[i - l] + B[i + o] + B[i - upw] + B[i + dn] - 4 * b) + wx * (B[i - l] - B[i + o]) + wy * (B[i - upw] - B[i + dn]) + 512) >> 10);
      let w = c + ((((c * (ONE - c - ((ec * EAT) >> 2) - (pc >> 3))) >> 14) * r + D * (C[i - l] + C[i + o] + C[i - upw] + C[i + dn] - 4 * c) + wx * (C[i - l] - C[i + o]) + wy * (C[i - upw] - C[i + dn]) + 512) >> 10);
      u = clip(u < THIN ? u - 24 : u, 0, ONE), v = clip(v < THIN ? v - 24 : v, 0, ONE), w = clip(w < THIN ? w - 24 : w, 0, ONE);
      if (come) {
        const slope = Math.abs(33 - x * 2) * 11, g = Math.min(HOLD, (k1 > 0 ? come - (far[i] >> 1) : rise + slope) >> 3);
        if (g > 0) {
          const t = (((s.run - (k1 > 0 ? far[i] : sway + slope) * 85) >> 6) % 768 + 768) % 768 >> 8; // whose turn it is
          u += (((t === 0 ? ONE : 0) - u) * g) >> 7, v += (((t === 1 ? ONE : 0) - v) * g) >> 7, w += (((t === 2 ? ONE : 0) - w) * g) >> 7;
        }
      }
      A[i] = u, B[i] = v, C[i] = w;
      // the colour of the node, how much there is of the one that eats it and of the one it eats
      let m = 0, own = u, f = v, g = w;
      if (v > u && v >= w) m = 1, own = v, f = w, g = u;
      else if (w > u && w > v) m = 2, own = w, f = u, g = v;
      const light = L[i] = m === V[i] >> 8 ? L[i] + (((rest - L[i]) * wane) >> 10) : fresh;
      // the one that eats it throws a shadow on it, and where all three are as strong as each other it is dark
      const over = (f * (16 - turn) + g * turn) >> 10;
      V[i] = m * 256 + ((light * Math.min(256 - ((over * over) >> 9), Math.max(80, (own - 4600) >> 3))) >> 16);
      if (m === 0) na++;
      else if (m === 1) nb++;
      else nc++;
    }
  }
  share[0] = na, share[1] = nb, share[2] = nc;
  if (s.st < 90) {
    if (s.st < 30) seep(s, s.sx, s.sy, s.sq, 3 + (s.st >> 1));
    if (s.st >= 60) seep(s, s.zx, s.zy, s.sz, s.st - 54 >> 1);
    s.st++;
  }
  if (--s.next <= 0 || (s.st >= 90 && Math.min(na, nb, nc) < 80)) begin(s), s.next = 180 + (rnd() & 127);
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  const tick = () => {
    if (Math.abs(want[1] - s.k[1]) > 2048) s.rush = 24;
    for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 1;
    if (s.turn < s.dir * 16) s.turn += 2;
    if (s.turn > s.dir * 16) s.turn -= 2;
    // while Reach is turned, and most of a second after, they fight four times as fast
    for (let i = s.rush > 0 && !first ? 4 : 1; i > 0; i--) step(s);
    if (s.rush > 0) s.rush--;
  };
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    for (let i = 0; i < 3; i++) s.ph[i] = rnd();
    for (let y = 0, i = 0; y < NY; y++) for (let x = 0; x < NX; x++, i++) s.far[i] = root(((2 * x - 33) * (2 * x - 33) + (2 * y - 65) * (2 * y - 65)) * 256);
    // thirty blots to begin with, and ten seconds of it before anyone looks
    for (let n = 0; n < 30; n++) {
      const h = rnd(), cx = (h & 255) % NX, cy = ((h >>> 8) & 255) % NY, c = n % 3;
      for (let y = Math.max(0, cy - 6); y <= Math.min(NY - 1, cy + 6); y++) for (let x = Math.max(0, cx - 6); x <= Math.min(NX - 1, cx + 6); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > 40) continue;
        const i = y * NX + x;
        s.A[i] = c === 0 ? ONE : 0, s.B[i] = c === 1 ? ONE : 0, s.C[i] = c === 2 ? ONE : 0;
      }
    }
    for (let i = 0; i < 300; i++) tick();
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.dir ^= 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, tick();
}

// where each LED looks: the node above and to the left of it, and how far past that, in 16ths
function maps(s, k4, near) {
  s.fold = k4, s.near = near;
  const deep = k4 < -20 ? -20 - k4 : k4 > 20 ? k4 - 20 : 0; // to 236
  const h = 1024 - Math.floor((deep * 832) / 236), zoom = 256 + deep; // half a tile, in 16ths of an LED
  const n = Math.min(3, (deep * 4) >> 8), co = COS[n], si = SINE[n];
  const tri = (a) => {
    const m = ((a % (2 * h)) + 2 * h) % (2 * h);
    return m > h ? 2 * h - m : m;
  };
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let X = 512 + (((x * 16 - 504) * near) >> 8), Y = 1024 + (((y * 16 - 1016) * near) >> 8);
    if (deep && k4 < 0) {
      let u = tri(X - 512 + (h >> 1)), v = tri(Y - 1024 + (h >> 1));
      const off = (h - 192) >> 1; // and each tile is folded once more, across its corner
      if (v - u > off) {
        const q = v - off;
        v = u + off, u = q;
      }
      X = 512 + (((u - (h >> 1)) * zoom) >> 8), Y = 1024 + (((v - (h >> 1)) * zoom) >> 8);
    } else if (deep) {
      let a = (Math.abs(x * 16 - 504) * near) >> 8, b = Y - 1024; // across and along the first mirror
      for (let i = 0; i < 5; i++) {
        const d = (a * co - b * si) >> 13;
        if (d > 0) a -= (d * co) >> 14, b += (d * si) >> 14;
        if (a < 0) a = -a;
      }
      X = 80 + deep * 3 + ((a * 5) >> 2), Y = 324 + deep * 3 + b;
    }
    X = clip((X >> 1) + 8, 0, 527), Y = clip((Y >> 1) + 8, 0, 1039);
    s.MI[p] = (Y >> 4) * NX + (X >> 4), s.MF[p] = (Y & 15) * 16 + (X & 15);
  }
}
// q of 32 parts of the colour b in the colour a
const mixed = (a, b, q) => {
  const rb = ((a & 0xff00ff) * (32 - q) + (b & 0xff00ff) * q) >>> 5, g = ((a & 0xff00) * (32 - q) + (b & 0xff00) * q) >>> 5;
  return (rb & 0xff00ff) | (g & 0xff00);
};

// where two colours meet between four nodes, or three: each is as light as at the corners that wear it, and at the seam itself the LED is a mix of the first two
function seam(s, i, w0, w1, w2, w3) {
  const { A, B, C, V } = s, j = [i, i + 1, i + NX, i + NX + 1], w = [w0, w1, w2, w3];
  const light = (q) => {
    let sum = 0, n = 0;
    for (const h of j) if (V[h] >> 8 === q) sum += V[h] & 255, n++;
    const mean = n < 2 ? sum : n < 3 ? sum >> 1 : (sum * 21846) >> 16; // for the corners that do not
    return LUT[q * 256 + (j.reduce((t, h, c) => t + (V[h] >> 8 === q ? V[h] & 255 : mean) * w[c], 0) >> 8)];
  };
  const much = [A, B, C].map((F, q) => (j.some((h) => V[h] >> 8 === q) ? j.reduce((t, h, c) => t + F[h] * w[c], 0) : -1));
  let m = 0, n = 1;
  if (much[1] > much[0]) m = 1, n = 0;
  if (much[2] > much[m]) n = m, m = 2;
  else if (much[2] > much[n]) n = 2;
  const lead = (much[m] - much[n]) >> 8;
  return lead < 1024 ? mixed(light(n), light(m), 16 + (lead >> 6)) : light(m);
}

export function draw(display, params) {
  const s = params.st, { V, MI, MF } = s, k4 = (s.k[3] + 128) >> 8;
  const near = 256 - (Math.max(0, ((s.k[1] + 128) >> 8) - 512) * 64 >> 9); // past the middle of Reach the eye comes closer too
  if (k4 !== s.fold || near !== s.near) maps(s, k4, near);
  for (let p = 0; p < W * H; p++) {
    const i = MI[p], fx = MF[p] & 15, fy = MF[p] >> 4, w3 = fx * fy, w1 = fx * 16 - w3, w2 = fy * 16 - w3, w0 = 256 - w1 - w2 - w3;
    const a = V[i], b = V[i + 1], c = V[i + NX], d = V[i + NX + 1];
    const dye = ((a ^ b) | (a ^ c) | (a ^ d)) < 256 ? LUT[(a * w0 + b * w1 + c * w2 + d * w3) >> 8] : seam(s, i, w0, w1, w2, w3);
    if (dye) display.setPixel(p & 63, p >> 6, dye >> 16, (dye >> 8) & 255, dye & 255);
  }
}
