// ===== Patternflow pattern =====
// Title:   The Other Other Side
// Family:  flexagon
// Idea:    A folded-paper hexagon has more faces than a sheet has sides: pinch three of its corners together and it opens from the middle like a flower, and up comes a face that was folded away inside, while the one you were looking at goes round to the back with its middle turned out to the rim.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the trihexaflexagon (Arthur H. Stone, 1939), as Martin Gardner told it in Scientific American, December 1956
// Round:   678
// ===============================
// @matrix 64x128
// @knobs Pinch=-1..1, Hexagons=1..5, Brush=-1..1, Askew=-1..1
//
// Knob 1: Pinch. Where in the fold they stop to rest: as cups that have not opened all the way at -1, lying flat at 0, as peaks already pinched for the next turn at 1.
// Knob 2: Hexagons. How many are on the wall: one across the whole panel at 1, five rows of small ones at 5.
// Knob 3: Brush. What they were painted with: a broad brush and one big shape each at -1, a fine one and many thin lines at 1.
// Knob 4: Askew. How they hang: all turned the same way at -1, corner to corner with light in between, close as a honeycomb at 0, each at an angle of its own and lapping over the next at 1.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const ONE = 65536; // one whole flex
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1280); // Bhaskara's sine, 1024 to the turn and a quarter more, Q14
for (let a = 0; a < 1280; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a & 512 ? -v : v;
}
// Every triangle keeps its shape while the hexagon folds. Three corners go down (or up) by b until they meet under the
// middle; the other three are carried e down by the paper between. Across and down for both, Q14, for b from 0 to 90 degrees.
const FOLD = new Int32Array(257 * 4);
for (let i = 0; i <= 256; i++) {
  const c = SIN[256 + i], s = SIN[i], a = c >> 1, n = (a * a + s * s) >> 14, r = isqrt(Math.max((n << 14) - 67108864, 0));
  FOLD.set([c, s, tdiv(a * 8192 + s * r, n), tdiv(s * 8192 - a * r, n)], i * 4);
}
// What can be painted on a sheet: strokes from one place on its triangle to another, across the sheet and up it in 1024ths,
// how wide, and which of the two pots it comes out of. The three corners are (0,0), (1024,0) and (512,887).
const PAINTS = [
  [0, 0, 0, 0, 470, -1, 1024, 0, 1024, 0, 400, 1, 512, 887, 512, 887, 330, 1],
  [0, 0, 700, 404, 210, -1, 1024, 0, 1024, 0, 330, 1, 512, 887, 512, 887, 330, 1],
  [0, 0, 1024, 0, 230, -1, 512, 887, 512, 887, 480, 1],
  [1024, 0, 512, 887, 270, 1, 0, 0, 0, 0, 430, -1],
  [512, 296, 512, 296, 300, -1, 0, 0, 0, 0, 250, 1, 1024, 0, 1024, 0, 200, 1],
  [512, 0, 256, 443, 190, 1, 1024, 0, 1024, 0, 330, -1, 512, 887, 512, 887, 200, -1, 0, 0, 0, 0, 180, -1],
  [0, 0, 512, 887, 200, 1, 1024, 0, 512, 296, 230, -1],
  [512, 0, 512, 296, 180, -1, 768, 443, 512, 296, 180, -1, 256, 443, 512, 296, 180, -1, 0, 0, 0, 0, 300, 1, 1024, 0, 1024, 0, 200, 1],
  [0, 0, 0, 0, 760, -1, 768, 443, 768, 443, 260, 1],
  [768, 0, 768, 443, 190, -1, 0, 0, 256, 148, 230, 1, 512, 887, 512, 887, 260, 1],
  [512, 0, 512, 0, 300, -1, 256, 443, 256, 443, 300, 1, 768, 443, 768, 443, 220, -1],
  [1024, 0, 256, 443, 170, -1, 512, 887, 512, 887, 420, 1, 0, 0, 0, 0, 240, 1],
];
const SHEETS = PAINTS.length;
const TEX = new Uint8Array(SHEETS * 4096 + 65); // each on 64 x 64, the triangle 32 to a side and 16 in from the edges; 128 is bare paper
for (let k = 0; k < SHEETS; k++) {
  const S = PAINTS[k];
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 64; i++) {
      let u = Math.max(i - 16, 0), v = Math.max(j - 16, 0);
      const over = u + v - 32; // off the sheet it is as it is at the edge
      if (over > 0) u = clip(u - (over >> 1), 0, 32), v = 32 - u;
      const x = u * 32 + v * 16, y = tdiv(v * 887, 32);
      let up = 0, dn = 0;
      for (let q = 0; q < S.length; q += 6) {
        const dx = S[q + 2] - S[q], dy = S[q + 3] - S[q + 1], l = dx * dx + dy * dy, px = x - S[q], py = y - S[q + 1];
        const t = l ? clip(tdiv((px * dx + py * dy) * 64, l), 0, 64) : 0, ex = px - tdiv(dx * t, 64), ey = py - tdiv(dy * t, 64);
        const d = tdiv((S[q + 4] - isqrt(ex * ex + ey * ey)) * 128, S[q + 4]);
        if (S[q + 5] > 0) up = Math.max(up, d);
        else dn = Math.max(dn, d);
      }
      TEX[k * 4096 + j * 64 + i] = clip(128 + up - dn, 0, 255);
    }
  }
}
// six pots of colour go together: a dark, a light, and four that shout; and what shines through where the wall is open
const POTS = [
  [0x10124a, 0xf6ecd6, 0xff4028, 0xffc81e, 0x1e50dc, 0x0a8055],
  [0x2e0a48, 0xffdce0, 0xff3278, 0xff8c14, 0x28d2c8, 0x6e28c8],
  [0x053828, 0xe6ffdc, 0xaae61e, 0xffb400, 0xff5a46, 0x00968c],
  [0x081a38, 0xe6f5ff, 0x32b4ff, 0xffe632, 0xff461e, 0x1e46e6],
  [0x2c0814, 0xfff0d2, 0xd2143c, 0xffa014, 0xff5a14, 0xb41478],
  [0x281450, 0xf0e6ff, 0xa078ff, 0xffaa6e, 0x3ce6dc, 0xff4696],
];
const GLOW = [
  [0xfff0d2, 0xff6eb4],
  [0xfffcb4, 0xbef032],
  [0xffebff, 0xb978ff],
  [0xf5ffbe, 0x78eb82],
  [0xdcffff, 0x32c3f5],
  [0xfffcd2, 0xffdc1e],
]; // near the lamp and far from it
// how the pots are used: the bare paper, three rings of the one, three rings of the other, inmost first
const USES = [
  [0, 2, 1, 3, 3, 0, 4],
  [1, 2, 0, 3, 4, 1, 0],
  [2, 1, 0, 3, 0, 3, 1],
  [3, 0, 2, 1, 4, 1, 0],
  [4, 1, 3, 0, 2, 1, 0],
  [5, 3, 0, 1, 1, 0, 2],
];
const RINGS = [0, 44, 72, 100, 156, 182, 210, 256]; // where one colour stops
const RSIZE = [0, 37, 24.6, 18.5, 14.8, 12.3].map((r) => Math.round(r * 256));
const MOST = 80;

const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (a, k) => ((((a & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * k) >>> 8) & 0xff00);
// paper laid over what is there, which is let through less
const over = (a, b, k) => {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a >>> 8) & 0xff00ff) * z + ((b >> 8) & 255) * k) & 0xff00ff00);
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return Math.floor(((s.rs >>> 16) * n) / 65536);
}

const newHex = () => ({ x: 0, y: 0, row: 0, col: 0, s: 0, v: 0, goal: 0, face: 0, wait: 0, own: 0, ox: 0, oy: 0, odd: 0, paint: [0, 0, 0], use: [0, 0, 0], era: [0, 0, 0], seen: [0, 0, 0] });
const newState = () => ({
  rs: 1, acc: 0, init: false, k1: 0, k3: 0, k4: 0, n: 0, per: 0, rows: 0, lampx: 0, lampy: 0,
  A: Array.from({ length: MOST }, newHex), many: 0, era: 0, pots: [0, 0], shine: 256, next: 0, sweep: 0, grand: 0,
  lut: new Uint32Array(2 * 6 * 3 * 256), made: false, sums: new Int32Array(513 * 3), ramp: new Uint32Array(256), lit: -1, pix: new Uint32Array(W * H),
});

// ---- the wall ------------------------------------------------------------------
const at = (s, r, c) => (r < 0 || r >= s.rows || c < 0 || c >= s.per ? -1 : r * s.per + c);
function beside(s, i, k) { // the six next to it
  const h = s.A[i], o = h.row & 1;
  return k < 2 ? at(s, h.row, h.col + (k ? 1 : -1)) : at(s, h.row + (k & 1 ? 1 : -1), h.col + (k < 4 ? o : o - 1));
}
function repaint(s, i, q) {
  const h = s.A[i];
  let u = 0;
  for (let go = 0; go < 8; go++) { // not on the same ground as anybody beside it
    u = rnd(s, 6);
    let ok = u !== h.use[(q + 2) % 3];
    for (let k = 0; k < 6 && ok; k++) {
      const j = beside(s, i, k);
      if (j >= 0 && s.A[j].use[s.A[j].face % 3] === u) ok = false;
    }
    if (ok) break;
  }
  h.use[q] = u;
  h.paint[q] = rnd(s, SHEETS);
  h.era[q] = s.era;
  h.seen[q] = rnd(s, 3);
}
function hang(s, n) {
  s.n = n;
  const R = RSIZE[n], dx = (R * 7094) >> 12, dy = (R * 3) >> 1; // 1.732
  const half = tdiv(32 * 256, dx) + 2, up = tdiv(64 * 256, dy) + 2;
  s.per = half * 2 + 1, s.rows = up * 2 + 1, s.many = 0;
  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.per; c++) {
      if (s.many >= MOST) continue;
      const h = s.A[s.many++];
      h.row = r, h.col = c;
      h.y = 64 * 256 + (r - up) * dy;
      h.x = 32 * 256 + (c - half) * dx + (r & 1 ? dx >> 1 : 0) - ((up & 1) ? dx >> 1 : 0);
      h.own = rnd(s, 512) - 256, h.ox = rnd(s, 512) - 256, h.oy = rnd(s, 512) - 256;
      h.odd = rnd(s, 2);
      h.goal = h.face = 9, h.s = 9 * ONE, h.v = 0, h.wait = 0;
      h.use[0] = h.use[1] = h.use[2] = 9;
    }
  }
  for (let i = 0; i < s.many; i++) for (let q = 0; q < 3; q++) repaint(s, i, q);
}
function open(s) { // begin with the middle one coming open, and one beside it about to
  const m = ((s.rows >> 1) * s.per) + (s.per >> 1), h = s.A[m], g = s.A[beside(s, m, 2)];
  h.s -= 25000, h.face = 9;
  g.wait = 50;
}
const seenAt = (h) => h.x > -4000 && h.x < 20400 && h.y > -4000 && h.y < 36800;
// who turns next, and after how many ticks
function stir(s) {
  s.sweep++;
  const kind = s.sweep % 5;
  if (kind === 4) { // across the wall, whichever way
    const a = rnd(s, 1024), cx = SIN[a + 256] >> 6, cy = SIN[a] >> 6;
    for (let i = 0; i < s.many; i++) {
      const h = s.A[i];
      if (!h.wait) h.wait = Math.max(100 + ((((h.x - 8192) >> 6) * cx + ((h.y - 16384) >> 6) * cy) >> 10), 1);
    }
    s.next = 330;
    return;
  }
  for (let k = 0, go = 0; k < 1 + (s.many >> 4) && go < 40; go++) {
    const h = s.A[rnd(s, s.many)];
    if (h.wait || !seenAt(h) || h.goal * ONE - h.s > 20000) continue;
    h.wait = 1 + rnd(s, 40);
    k++;
  }
  s.next = 80 + rnd(s, 60);
}
function tick(s) {
  s.lampx = (s.lampx + 8) & 16383, s.lampy = (s.lampy + 5) & 16383;
  if (s.shine < 256) s.shine++;
  if (--s.next <= 0) stir(s);
  if (--s.grand <= 0) { // once in a while everything is painted afresh from other pots, from the top down
    s.grand = 2700 + rnd(s, 900);
    const was = s.pots[s.era & 1];
    s.era = (s.era + 1) & 255;
    s.pots[s.era & 1] = (was + 1 + rnd(s, POTS.length - 1)) % POTS.length;
    s.made = false;
    s.shine = 0;
    for (let i = 0; i < s.many; i++) s.A[i].wait = Math.max(20 + ((s.A[i].y + 6000) >> 7), 1) + rnd(s, 20);
    s.next = 460;
  }
  const rest = s.k1 * 72; // of ONE
  for (let i = 0; i < s.many; i++) {
    const h = s.A[i];
    if (h.wait && !--h.wait) h.goal++;
    const d = h.goal * ONE + rest - h.s;
    h.v += ((d * 5) >> 10) - ((h.v * 34) >> 8);
    h.v = clip(h.v, -400, 400);
    h.s += h.v;
    if (h.goal > 900) h.goal -= 900, h.face -= 900, h.s -= 900 * ONE;
    const n = (h.s + 32768) >> 16;
    if (n > h.face) { // through the middle: here comes the other other side
      h.face = n;
      const q = n % 3;
      if (h.era[q] !== s.era || ++h.seen[q] > 3) repaint(s, i, q);
      for (let k = 0; k < 6; k++) { // and the rest of them feel it
        const j = beside(s, i, k);
        if (j >= 0) s.A[j].v += rnd(s, 2) ? 260 : -260;
      }
    }
  }
}

// ---- colours -------------------------------------------------------------------
// how fast the paint changes across a sheet, Q8
const fine = (s) => (s.k3 < 0 ? 256 + ((s.k3 * 140) >> 8) : 256 + ((s.k3 * 330) >> 8));
// every pot used every way, as the paint goes from the one middle to the other, with the edges as soft as an LED is wide,
// and twice and four times as soft for when the sheet is seen from the side
function mixPots(s) {
  s.made = true;
  const { sums, lut } = s, per = tdiv(128 * 256 * fine(s), RSIZE[s.n] * 100) + 1; // levels to the LED, about
  for (let e = 0; e < 2; e++) {
    for (let u = 0; u < 6; u++) {
      const U = USES[u], P = POTS[s.pots[e]];
      for (let i = 0, k = 3; i < 512; i++) { // added up from 128 before to 128 after
        const l = (i + 128) & 255;
        if (l === 0) k = 0;
        while (l >= RINGS[k + 1]) k++;
        const c = P[U[k < 3 ? k + 1 : k === 3 ? 0 : 10 - k]];
        sums[i * 3 + 3] = sums[i * 3] + (c >> 16), sums[i * 3 + 4] = sums[i * 3 + 1] + ((c >> 8) & 255), sums[i * 3 + 5] = sums[i * 3 + 2] + (c & 255);
      }
      for (let b = 0; b < 3; b++) {
        const w = clip(per << b, 2, 100), o = (e * 18 + u * 3 + b) * 256;
        for (let i = 0; i < 256; i++) {
          const a = (i + 128 - (w >> 1)) * 3, z = a + w * 3;
          lut[o + i] = rgb(tdiv(sums[z] - sums[a], w), tdiv(sums[z + 1] - sums[a + 1], w), tdiv(sums[z + 2] - sums[a + 2], w));
        }
      }
    }
  }
}
// what comes through from behind, by how far the lamp is; when the pots change it changes with them
function mixGlow(s) {
  const a = GLOW[s.pots[(s.era + 1) & 1]], b = GLOW[s.pots[s.era & 1]], near = mix(a[0], b[0], s.shine), far = mix(a[1], b[1], s.shine);
  for (let i = 0; i < 256; i++) s.ramp[i] = dim(mix(far, near, tdiv(65536, 256 + i * 14)), 256 - (i >> 1));
  s.lit = s.shine;
}

export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  const n = clip(Math.floor(kv[1] + 0.5), 1, 5), k3 = kn(kv[2]), k4 = kn(kv[3]);
  s.k4 = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.pots[0] = rnd(s, POTS.length);
    s.next = 150, s.grand = 2400;
  }
  if (n !== s.n || k3 !== s.k3) s.made = false;
  s.k3 = k3;
  if (n !== s.n) {
    const first = !s.n;
    hang(s, n);
    if (first) open(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
  if (!s.made) mixPots(s);
  if (s.lit !== s.shine) mixGlow(s);
}

// ---- drawing ---------------------------------------------------------------------
const LEAN = 5734, SLANT = 2200; // how far up and to the left on the panel a thing goes that stands one out from the wall, Q14
const LX = -7400, LY = -8600, LZ = 11700; // where the lamp is, Q14
const X = new Int32Array(7), Y = new Int32Array(7), PX = new Int32Array(7), PY = new Int32Array(7), PZ = new Int32Array(7);
const ORDER = new Int32Array(6), KEY = new Int32Array(6), FACING = new Int32Array(6), RANK = new Int32Array(6);
const TU = [4096, 12288, 4096], TV = [4096, 4096, 12288]; // the corners of a sheet, 256ths of a 32nd

function triangle(s, a, b, c, ta, tb, tc, tex, lut, shade, rim, gain, soft) {
  const { pix } = s, x0 = X[a], y0 = Y[a], x1 = X[b], y1 = Y[b], x2 = X[c], y2 = Y[c];
  let D = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  const sg = D < 0 ? -1 : 1;
  const top = Math.max((Math.min(y0, y1, y2) - 128) >> 8, 0), bot = Math.min((Math.max(y0, y1, y2) + 128) >> 8, H - 1);
  const lft = Math.max((Math.min(x0, x1, x2) - 128) >> 8, 0), rgt = Math.min((Math.max(x0, x1, x2) + 128) >> 8, W - 1);
  if (top > bot || lft > rgt) return;
  // how far inside each edge, Q8 of an LED: from a to b, b to c, c to a
  const sx = lft * 256 + 128, sy = top * 256 + 128;
  const edge = (xa, ya, xb, yb, more, out) => {
    const dx = xb - xa, dy = yb - ya, l = Math.max(isqrt(dx * dx + dy * dy), 1);
    out[0] = tdiv(-dy * 65536, l) * sg, out[1] = tdiv(dx * 65536, l) * sg;
    out[2] = ((sx - xa) * (out[0] >> 4) + (sy - ya) * (out[1] >> 4)) >> 4;
    out[2] += more * 256;
  };
  edge(x0, y0, x1, y1, (soft & 1) * 256, E0), edge(x1, y1, x2, y2, 0, E1), edge(x2, y2, x0, y0, (soft >> 1) * 256, E2);
  let ux = 0, uy = 0, vx = 0, vy = 0, u0, v0;
  if (iabs(D) > 40000) {
    const g = (p, q) => tdiv(p * 65536, D);
    const du1 = TU[tb] - TU[ta], du2 = TU[tc] - TU[ta], dv1 = TV[tb] - TV[ta], dv2 = TV[tc] - TV[ta];
    ux = g(du1 * (y2 - y0) - du2 * (y1 - y0)), uy = g(du2 * (x1 - x0) - du1 * (x2 - x0));
    vx = g(dv1 * (y2 - y0) - dv2 * (y1 - y0)), vy = g(dv2 * (x1 - x0) - dv1 * (x2 - x0));
    u0 = TU[ta] * 256 + (((sx - x0) * (ux >> 4) + (sy - y0) * (uy >> 4)) >> 4);
    v0 = TV[ta] * 256 + (((sx - x0) * (vx >> 4) + (sy - y0) * (vy >> 4)) >> 4);
  } else u0 = v0 = 6826 * 256;
  for (let y = top; y <= bot; y++) {
    let e0 = E0[2], e1 = E1[2], e2 = E2[2], u = u0, v = v0, on = false;
    for (let x = lft, p = y * W + lft; x <= rgt; x++, p++, e0 += E0[0], e1 += E1[0], e2 += E2[0], u += ux, v += vx) {
      let m = e0 < e2 ? e0 : e2;
      if (e1 < m) m = e1;
      if (m <= -32768) {
        if (on) break;
        continue;
      }
      on = true;
      // what is painted there, from the four nearest
      const i = tex + (((v >> 10) & 0xfc0) | ((u >> 16) & 63)), fu = (u >> 8) & 255, fv = (v >> 8) & 255;
      const f0 = TEX[i] * (256 - fu) + TEX[i + 1] * fu, f1 = TEX[i + 64] * (256 - fu) + TEX[i + 65] * fu;
      const f = ((f0 >> 4) * (256 - fv) + (f1 >> 4) * fv) >> 4; // Q8
      let c0 = lut[((((f - 32768) * gain) >> 16) + 128) & 255];
      let k = shade;
      if (e1 < 65536) k = (k * (rim + (((Math.max(e1, 0) >> 8) * (250 - rim)) >> 8))) >> 8;
      c0 = dim(c0, k);
      const cov = (m + 32768) >> 8;
      pix[p] = cov >= 256 ? c0 : over(pix[p], c0, cov);
    }
    E0[2] += E0[1], E1[2] += E1[1], E2[2] += E2[1], u0 += uy, v0 += vy;
  }
}
const E0 = new Int32Array(3), E1 = new Int32Array(3), E2 = new Int32Array(3);

function hexagon(s, h) {
  const n = (h.s + 32768) >> 16, d = h.s - n * ONE, cup = d < 0, F = (iabs(d) >> 8) * 8;
  const q = n % 3, turn = tdiv(n, 3) % 3, odd = (n + h.odd + (cup ? 1 : 0)) & 1;
  let R = RSIZE[s.n], x = h.x, y = h.y, th = 768;
  if (s.k4 < 0) th += (-s.k4 * 94) >> 8, R -= (R * -s.k4 * 34) >> 16;
  else if (s.k4) th += (h.own * s.k4) >> 9, x += (((h.ox * s.k4) >> 8) * R) >> 9, y += (((h.oy * s.k4) >> 8) * R) >> 9;
  if (x + R < -2000 || x - R > W * 256 + 2000 || y + R * 2 < 0 || y - R * 2 > H * 256) return;
  const cb = FOLD[F], sb = FOLD[F + 1], ce = FOLD[F + 2], se = FOLD[F + 3], sign = cup ? 1 : -1;
  const z0 = cup ? -(sb >> 3) : (sb * 7) >> 3;
  PX[0] = PY[0] = 0, PZ[0] = z0;
  for (let k = 0; k < 6; k++) {
    const a = (th + ((k * 2731) >> 4)) & 1023, fin = (k + odd) & 1, r = fin ? ce : cb;
    PX[k + 1] = (SIN[a + 256] * r) >> 14, PY[k + 1] = (SIN[a] * r) >> 14, PZ[k + 1] = z0 + sign * (fin ? se : sb);
  }
  for (let k = 0; k < 7; k++) {
    X[k] = x + (((PX[k] - ((PZ[k] * SLANT) >> 14)) * R) >> 14);
    Y[k] = y + (((PY[k] - ((PZ[k] * LEAN) >> 14)) * R) >> 14);
  }
  for (let k = 0; k < 6; k++) {
    const b = k + 1, c = ((k + 1) % 6) + 1;
    FACING[k] = (X[b] - X[0]) * (Y[c] - Y[0]) - (Y[b] - Y[0]) * (X[c] - X[0]) >= 0 ? 1 : 0;
    KEY[k] = PY[b] + PY[c];
    let j = k;
    for (; j > 0 && KEY[ORDER[j - 1]] > KEY[k]; j--) ORDER[j] = ORDER[j - 1];
    ORDER[j] = k;
  }
  for (let j = 0; j < 6; j++) RANK[ORDER[j]] = j;
  const tex = h.paint[q] * 4096;
  const gain = fine(s);
  for (let j = 0; j < 6; j++) {
    const k = ORDER[j], b = k + 1, c = ((k + 1) % 6) + 1, before = (k + 5) % 6, after = (k + 1) % 6;
    // The light on it: its normal always comes out as long as the triangle is big, 0.866. Paper that has once been folded
    // never lies quite flat again, so each leans out a little from the middle, for the light alone.
    const ax = (PX[b] - PX[0]) >> 4, ay = (PY[b] - PY[0]) >> 4, az = (PZ[b] - PZ[0]) >> 4, bx = (PX[c] - PX[0]) >> 4, by = (PY[c] - PY[0]) >> 4, bz = (PZ[c] - PZ[0]) >> 4;
    const nx = ((ay * bz - az * by) >> 10) + ((PX[b] + PX[c]) >> 7), ny = ((az * bx - ax * bz) >> 10) + ((PY[b] + PY[c]) >> 7), nz = (ax * by - ay * bx) >> 10;
    let lit = (nx * LX + ny * LY + nz * LZ) >> 14;
    if (!FACING[k]) lit = -lit;
    const lamp = (Math.max(lit, 0) * 178) >> 10, shade = Math.min(lamp < 72 ? 164 + (lamp >> 1) : 128 + lamp, 256); // the shadows are half as deep as they would be
    const seen = FACING[k];
    const soft = (FACING[before] === seen && RANK[before] > j ? 1 : 0) | (FACING[after] === seen && RANK[after] > j ? 2 : 0);
    const p1 = (turn + 1 + (k & 1)) % 3, p2 = (turn + 2 - (k & 1)) % 3;
    const blur = cb > 11000 ? 0 : cb > 3000 ? 1 : 2;
    const o = ((h.era[q] & 1) * 18 + h.use[q] * 3 + blur) * 256;
    triangle(s, 0, b, c, turn, p1, p2, tex, s.lut.subarray(o, o + 256), shade, 180 - ((16384 - cb) >> 7), seen ? gain : 0, soft);
  }
}
export function draw(display, params) {
  const s = params.st, { pix, ramp } = s;
  // a lamp wanders about behind the wall
  const cx = 32 + ((SIN[s.lampx >> 4] * 26) >> 14), cy = 64 + ((SIN[s.lampy >> 4] * 52) >> 14);
  pix.fill(0xff000000); // the top byte is how much still shows from behind
  for (let i = 0; i < s.many; i++) hexagon(s, s.A[i]);
  for (let y = 0, p = 0; y < H; y++) {
    for (let x = 0; x < W; x++, p++) {
      let c = pix[p];
      const t = c >>> 24;
      if (t) c = (c & 0xffffff) + dim(ramp[((x - cx) * (x - cx) + (((y - cy) * (y - cy)) >> 1)) >> 6], t);
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
