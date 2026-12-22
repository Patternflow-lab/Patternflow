// ===== Patternflow pattern =====
// Title:   Bookmatch
// Family:  bookmatch
// Idea:    A block of fused coloured glass is sawn into thin leaves and every two neighbours are opened like a book, so each streak of colour meets its own mirror image at the seam and masks, moths and orchids look back that nobody drew.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: book-matching, the cabinetmaker's way of laying two neighbouring leaves of veneer or stone, pattern round 660
// Round:   660
// ===============================
// @matrix 64x128
// @knobs Melt=-1..1, Leaves=2..16, Kerf=0..1, Riffle=-1..1
//
// Knob 1: Melt. How far the kiln let the layers run, from the straight stripes they were stacked in at -1 to folds full of eyes at 1.
// Knob 2: Leaves. How many leaves cover the panel: two tall ones make one book, then four, eight and sixteen, each mirrored across every seam it has.
// Knob 3: Kerf. How much glass the saw eats between two leaves. At 0 they mirror each other exactly, and the more is lost the less the halves know each other.
// Knob 4: Riffle. How the leaves come over, from one left to lie for five seconds at -1 to a flip book of three a second at 1. While it is turned it runs a thumb over the edges and lifts them itself.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const FACES = 4; // cut faces kept at once: two leaves in the air at most, and the next one cut and waiting
const PAL = 2048; // steps in one block's run of layers
const D = 116; // the eye is this many LEDs up
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[(a >> 6) & 1023], cs = (a) => SIN[((a >> 6) + 256) & 1023];
const EASE = new Int32Array(257); // smoothstep, 0 to 256
for (let i = 0; i <= 256; i++) EASE[i] = (i * i * (768 - 2 * i)) >> 16;

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
// the blocks: the layers of glass in each, colour and how thick
const BLOCKS = [
  [0x0a1650, 9, 0x0a8496, 6, 0x78f0dc, 3, 0x4a0a1e, 7, 0xf0640f, 7, 0xffe8b8, 3],
  [0x2a1038, 9, 0xd2507d, 7, 0xffdcd2, 3, 0x0e3e40, 7, 0x64b496, 6],
  [0x0e164a, 8, 0x2c60d2, 6, 0xfff0d2, 3, 0xe65a32, 7, 0x561220, 6, 0xf5b950, 3],
  [0x1a0e40, 8, 0x6c4ac8, 7, 0xe6d7ff, 3, 0x5a1c1e, 7, 0xf5a546, 6],
  [0x0a1c46, 8, 0x4696e1, 6, 0xebf5ff, 3, 0x46123c, 7, 0xeb6e87, 6],
  [0x0a2e34, 8, 0x3c9b78, 6, 0xf0f5be, 3, 0x501628, 7, 0xeb823c, 6],
];
const SUM = [];
for (let b = 0; b < BLOCKS.length; b++) {
  // every colour of the run added up from its start, so the mean of any stretch of it is one subtraction
  const B = BLOCKS[b], n = B.length >> 1, S = new Int32Array((PAL + 1) * 3);
  let all = 0;
  for (let i = 0; i < n; i++) all += B[i * 2 + 1];
  let i = 0, from = 0;
  for (let x = 0; x < PAL; x++) {
    while (x >= tdiv((from + B[i * 2 + 1]) * PAL, all)) from += B[i++ * 2 + 1];
    const x0 = tdiv(from * PAL, all), x1 = tdiv((from + B[i * 2 + 1]) * PAL, all);
    const k = tdiv((x - x0) * 256, x1 - x0); // how far through the layer
    const c = B[i * 2], l = 290 - ((k * 100) >> 8);
    for (let ch = 0; ch < 3; ch++) S[(x + 1) * 3 + ch] = S[x * 3 + ch] + Math.min(((((c >> (16 - ch * 8)) & 255) * l) >> 8), 255);
  }
  SUM.push(S);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// A slope for every corner of a lattice in the glass, eased between corners. One octave of it is kept for a leaf as the
// two rows of corners round the row being cut, already settled for the leaf's depth: P is the slope down, Q what the
// depth adds, G the slope across. They are worked out again only when the cut comes to a new row of corners.
const newOctave = () => ({ y: -9, P: new Int32Array(24), Q: new Int32Array(24), G: new Int32Array(24), V: new Int32Array(12), A: new Int32Array(12) });
function corners(o, r, n, x0, y, Z) {
  const z = Z >> 8, fz = Z & 255, ez = EASE[fz];
  for (let i = 0; i < n; i++) {
    let p = 0, q = 0, g = 0;
    for (let k = 0; k < 2; k++) {
      let h = Math.imul(x0 + i, 0x165667b1) ^ Math.imul(y, 0x27d4eb2f) ^ Math.imul(z + k, 0x4cf5ad43);
      h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
      h ^= h >>> 15;
      const e = k ? ez : 256 - ez;
      g += ((h & 255) - 128) * e;
      p += (((h >> 8) & 255) - 128) * e;
      q += ((((h >> 16) & 255) - 128) * (fz - k * 256) * e) >> 8;
    }
    o.P[r * 12 + i] = p;
    o.Q[r * 12 + i] = q;
    o.G[r * 12 + i] = g;
  }
}
// adds one row of the octave to R: w + 1 places dX apart from the corner x0 on, at Y down and Z deep
function add(o, R, w, x0, dX, Y, Z, amp) {
  const n = ((w * dX) >> 8) + 2, y = Y >> 8, fy = Y & 255, ey = EASE[fy];
  if (y !== o.y) {
    if (y === o.y + 1) {
      for (let i = 0; i < 12; i++) {
        o.P[i] = o.P[i + 12];
        o.Q[i] = o.Q[i + 12];
        o.G[i] = o.G[i + 12];
      }
    } else corners(o, 0, n, x0, y, Z);
    corners(o, 1, n, x0, y + 1, Z);
    o.y = y;
  }
  for (let i = 0; i < n; i++) {
    const a = ((o.P[i] * fy) >> 8) + o.Q[i], b = ((o.P[i + 12] * (fy - 256)) >> 8) + o.Q[i + 12];
    o.V[i] = (a * (256 - ey) + b * ey) >> 8; // 65536 at most
    o.A[i] = (o.G[i] * (256 - ey) + o.G[i + 12] * ey) >> 16; // 128 at most
  }
  for (let i = 0, X = 0; i <= w; i++, X += dX) {
    const c = X >> 8, f = X & 255, a = o.V[c] + o.A[c] * f, b = o.V[c + 1] + o.A[c + 1] * (f - 256);
    R[i] += ((a + (((b - a) * EASE[f]) >> 8)) * amp) >> 14;
  }
}
const PART = new Int32Array(1025); // 65536 over how many
for (let i = 1; i <= 1024; i++) PART[i] = tdiv(65536, i);
// how the leaves are laid: across, down
const ACROSS = [2, 2, 4, 4], DOWN = [1, 2, 2, 4], FINE = [256, 300, 350, 380], CALM = [256, 230, 175, 150], ROUGH = [70, 60, 44, 36];
const layOf = (k2) => (k2 < 768 ? 0 : k2 < 1536 ? 1 : k2 < 3072 ? 2 : 3);
const PER = 9; // faces cut from one block
const CUT = 2048; // LEDs of glass the saw gets through in one update
// Starts cutting the face numbered i for the lay given. A face is cut a few rows an update into the spare, and changes
// places with the one it stands for when it is done, so nobody sees it half cut.
function start(s, i, lay) {
  const w = s.cut;
  w.i = i;
  w.lay = lay;
  w.ver = s.ver;
  w.melt = s.melt;
  w.kerf = s.kerf;
  w.leaf = w.row = 0;
}
// One row of one leaf, u running away from the seam. With nothing lost to the saw every leaf is the first one again.
function saw(s) {
  const c = s.cut, l = c.lay, m = c.melt, y = c.row, nx = ACROSS[l], ny = DOWN[l], w = W / nx, h = H / ny;
  const block = tdiv(c.i, PER) + s.seed, seed = (Math.imul(block, 40503) >>> 4) & 1023, S = SUM[block % BLOCKS.length], z = (c.i % PER) * 700 + c.leaf * c.kerf * 11;
  const lin = ((512 - m) * (512 - m)) >> 9, amp = ((160 + ((m * 1640) >> 9)) * CALM[l]) >> 8, d1 = (15 * FINE[l]) >> 8, d2 = (34 * FINE[l]) >> 8;
  if (!y) for (let i = 0; i < 3; i++) c.oct[i].y = -9;
  // the layers as they were stacked, then what the kiln did to them
  const A = c.rows[y & 1], B = c.rows[(y + 1) & 1], wisp = c.rows[2], f = ((y * (seed & 1 ? 34 : -34) + ((z * 20) >> 8)) * lin) >> 9, df = (26 * lin) >> 9;
  for (let i = 0; i <= w; i++) B[i] = f + df * i + 40000;
  add(c.oct[0], B, w, seed * 911, d1, y * d1, ((z * 15) >> 8) + 4000, amp);
  add(c.oct[1], B, w, seed * 577, d2, y * d2, ((z * 31) >> 8) + 9000, (amp * ROUGH[l]) >> 8);
  if (y) {
    for (let i = 0; i <= w; i++) wisp[i] = 0;
    add(c.oct[2], wisp, w, seed * 313, 60, y * 13, ((z * 20) >> 8) + 3000, 36);
    for (let i = 0; i < w; i++) {
      const a = A[i], b = A[i + 1], d = B[i], e = B[i + 1];
      const lo = Math.min(a, b, d, e), n = clip(Math.max(a, b, d, e) - lo, 8, 1024), part = PART[n];
      const x0 = (lo & (PAL - 1)) * 3, x1 = x0 + n * 3, over = x1 > PAL * 3, x2 = over ? x1 - PAL * 3 : x1;
      const light = 256 + wisp[i] + clip((a * 2 - b - d) >> 2, -56, 56) - (i ? 0 : 60);
      let col = 0;
      for (let ch = 0; ch < 3; ch++) col = (col << 8) | Math.min((((S[x2 + ch] - S[x0 + ch] + (over ? S[PAL * 3 + ch] : 0)) * part) >> 16) * light >> 8, 255);
      for (let j = c.leaf; j < nx * ny; j++) {
        const cx = j % nx, cy = tdiv(j, nx);
        s.spare[(cy * h + (cy & 1 ? h - y : y - 1)) * W + cx * w + (cx & 1 ? i : w - 1 - i)] = col;
        if (c.kerf) break;
      }
    }
  }
  if (++c.row > h) {
    c.row = 0;
    if (!c.kerf || ++c.leaf === nx * ny) {
      const o = s.faces[c.i % FACES];
      if (o.i === c.i || c.i === s.cur + 1) {
        const px = o.px;
        o.px = s.spare;
        s.spare = px;
        o.i = c.i;
        o.lay = l;
        o.ver = c.ver;
      }
      c.i = -1;
    }
  }
  return w;
}
const ready = (s) => {
  const o = s.faces[(s.cur + 1) % FACES];
  return o.i === s.cur + 1 && o.lay === s.lay;
};
// What to cut now: the next face if its turn has come, or else the one lying there longest since a knob moved
function choose(s) {
  if (!ready(s) && (s.wait < 12 || s.now)) return start(s, s.cur + 1, s.lay);
  let old = -1;
  for (let j = s.cur; j >= s.rest; j--) if (s.faces[j % FACES].ver !== s.ver && (old < 0 || s.faces[j % FACES].ver < s.faces[old % FACES].ver)) old = j;
  if (old >= 0) start(s, old, s.faces[old % FACES].lay);
  else if (!ready(s) || s.faces[(s.cur + 1) % FACES].ver !== s.ver) start(s, s.cur + 1, s.lay);
}
function newState() {
  const faces = [], cut = { i: -1, lay: 0, ver: 0, melt: 0, kerf: 0, leaf: 0, row: 0, rows: [], oct: [] };
  for (let i = 0; i < FACES; i++) faces.push({ i: -1, lay: 0, ver: -1, px: new Uint32Array(N) });
  for (let i = 0; i < 3; i++) {
    cut.rows.push(new Int32Array(33));
    cut.oct.push(newOctave());
  }
  return { rs: 1, acc: 0, init: false, t: 0, seed: 0, ver: 0, melt: 256, kerf: 0, lay: 0, faces, spare: new Uint32Array(N), cut, cur: 0, rest: 0, wait: 60, ph: new Int32Array(8), glow: new Int32Array(8).fill(99), k1: 0, k2: 0, k3: 0, k4: 0, now: 0, thumb: 0 };
}
const GAP = [330, 230, 130, 46, 17]; // ticks from one turning to the next
const DUR = [92, 84, 76, 58, 40]; // and how long one takes
const step = (T, k) => T[k >> 7] + (((T[Math.min((k >> 7) + 1, 4)] - T[k >> 7]) * (k & 127)) >> 7);
const THUMB = 48; // a turn of Riffle this long runs the thumb over one leaf
const LAG = 8; // ticks a book waits for the one before it
const last = (lay) => (ACROSS[lay] >> 1) + DOWN[lay] - 2; // how many waits the last book has
function tick(s) {
  s.t++;
  const lay = layOf(s.k2);
  if (lay !== s.lay) {
    s.lay = lay;
    s.now = 1;
  }
  if (iabs(s.k4 - s.thumb) >= THUMB) {
    s.thumb = s.k4;
    s.now = 1;
  }
  const gap = step(GAP, s.k4 + 256);
  s.wait = Math.min(s.wait, gap + (gap >> 2)); // turned up, it does not sit out the old wait
  const melt = s.k1 + 256, kerf = s.k3;
  if (melt !== s.melt || kerf !== s.kerf) {
    s.melt = melt;
    s.kerf = kerf;
    s.ver++;
  }
  // leaves in the air: s.rest is the face lying on the left, s.cur the one lying on the right
  const go = tdiv(65536, step(DUR, s.k4 + 256));
  for (let b = 0; b < 8; b++) if (s.glow[b] < 99) s.glow[b]++;
  for (let j = s.rest; j < s.cur; j++) {
    const p = s.ph[j & 7], l = s.faces[(j + 1) % FACES].lay, n = ACROSS[l] >> 1;
    for (let b = 0; b < n * DOWN[l]; b++) {
      const due = 65536 + go * LAG * ((b % n) + tdiv(b, n));
      if (p < due && p + go >= due) s.glow[b] = 0;
    }
    s.ph[j & 7] = p + go;
  }
  while (s.rest < s.cur && s.ph[s.rest & 7] >= 65536 + go * LAG * last(s.faces[(s.rest + 1) % FACES].lay)) s.rest++;
  if ((--s.wait <= 0 || s.now) && s.cur - s.rest < FACES - 2 && ready(s)) {
    s.ph[s.cur & 7] = 0;
    s.cur++;
    s.now = 0;
    s.wait = gap + ((gap * (rnd(s, 100) - 40)) >> 8);
  }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 512, 4096);
  s.k3 = kn(kv[2], 0, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.seed = rnd(s, 1000);
    s.lay = layOf(s.k2);
    s.melt = s.k1 + 256;
    s.kerf = s.k3;
    s.thumb = s.k4;
    start(s, 1, s.lay);
    while (s.cut.i >= 0) saw(s);
    s.cur = s.rest = 1;
    s.init = true;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
  for (let left = CUT; left > 0; left -= saw(s)) {
    if (s.cut.i < 0) choose(s);
    if (s.cut.i < 0) break;
  }
}
const GX = new Int32Array(W), GY = new Int32Array(H), LX = new Int32Array(W);
const bell = (d) => tdiv(256 * 900, 900 + d * d); // light round a lamp
// how far leaf j has turned over the seam in a book n waits from the first: 0 to 32768, half a turn
const angle = (s, j, n, lagp) => EASE[clip(s.ph[j & 7] - n * lagp, 0, 65536) >> 8] * 128;
// a colour with l 256ths of the light on it, red and blue in one multiplication and each stopped at 255
const stop = (a, g) => {
  const o = a & 0x1000100;
  return ((a | (o - (o >> 8))) & 0xff00ff) | (Math.min(g, 255) << 8);
};
function lit(c, l) {
  const k = Math.min(l, 511) >> 1;
  return stop((Math.imul(c & 0xff00ff, k) >>> 7) & 0x1ff01ff, (((c >> 8) & 255) * k) >> 7);
}
// the same for a colour between four LEDs, taken from the three nearest it: f along from a to b, g along from a to c
function between(a, b, c, d, f, g, l) {
  const k = Math.min(l, 511) >> 1;
  if (f + g > 256) {
    a = d;
    const t = f;
    f = 256 - g;
    g = 256 - t;
  }
  f = (f * k) >> 8;
  g = (g * k) >> 8;
  const e = k - f - g;
  return stop((((a & 0xff00ff) * e + (b & 0xff00ff) * f + (c & 0xff00ff) * g) >>> 7) & 0x1ff01ff, (((a >> 8) & 255) * e + ((b >> 8) & 255) * f + ((c >> 8) & 255) * g) >> 7);
}
const glass = (x, y) => 180 + ((GX[x] * GY[y] * 150) >> 16);
export function draw(display, params) {
  const s = params.st, buf = params.buf || (params.buf = new Uint32Array(N));
  const lx = 32 + ((26 * sn(s.t * 53)) >> 14), ly = 64 + ((54 * sn(s.t * 37 + 9000)) >> 14);
  for (let x = 0; x < W; x++) GX[x] = bell(x - lx);
  for (let y = 0; y < H; y++) GY[y] = bell((y - ly) >> 1);
  const lagp = tdiv(65536, step(DUR, s.k4 + 256)) * LAG;
  buf.set(s.faces[s.rest % FACES].px);
  // what lies under the leaves in the air, and what has landed
  for (let j = s.rest; j < s.cur; j++) {
    const o = s.faces[(j + 1) % FACES], nb = ACROSS[o.lay] >> 1, ny = DOWN[o.lay], w = W / nb / 2, h = H / ny;
    for (let b = 0; b < nb * ny; b++) {
      const cx = b % nb, cy = tdiv(b, nb), a = angle(s, j, cx + cy, lagp), x1 = (cx + 1) * 2 * w, x0 = x1 - (a === 32768 ? 2 * w : w);
      if (a) for (let y = cy * h; y < cy * h + h; y++) for (let x = x0; x < x1; x++) buf[y * W + x] = o.px[y * W + x];
    }
  }
  // light through the glass that lies flat
  const top = s.faces[s.cur % FACES], nb = ACROSS[top.lay] >> 1, ny = DOWN[top.lay], w = W / nb / 2, h = H / ny;
  for (let b = 0; b < nb * ny; b++) {
    const cx = b % nb, cy = tdiv(b, nb), xs = (cx * 2 + 1) * w;
    LX.fill(256);
    for (let j = s.rest; j < s.cur; j++) {
      const a = angle(s, j, cx + cy, lagp);
      if (a <= 0 || a >= 32768) continue;
      // the leaf in the air keeps the light off what it hangs over
      const reach = (Math.max(iabs(cs(a)), (sn(a) * 5) >> 3) * w) >> 14, deep = Math.min(sn(a) >> 7, 150 - ((sn(a) * 90) >> 14));
      for (let d = 0; d < w; d++) {
        const x = a < 16384 ? xs + d : xs - 1 - d;
        LX[x] = (LX[x] * (256 - ((deep * clip((reach + 4 - d) * 32, 0, 256)) >> 8))) >> 8;
      }
    }
    const age = s.glow[b];
    if (age < 40)
      for (let x = xs - w; x < xs + w; x++) {
        const d = x < xs ? xs - 1 - x : x - xs;
        LX[x] += tdiv(clip(160 - iabs(d * 16 - age * 20), 0, 160) * (40 - age), 40);
      }
    for (let y = cy * h; y < cy * h + h; y++)
      for (let x = xs - w, p = y * W + x; x < xs + w; x++, p++) buf[p] = lit(buf[p], (glass(x, y) * LX[x]) >> 8);
  }
  // leaves in the air: on the right the last lifted lies lowest, on the left the first
  for (let side = 0; side < 2; side++)
    for (let q = s.rest; q < s.cur; q++) {
      const j = side ? q : s.cur - 1 - (q - s.rest);
      const o = s.faces[(j + 1) % FACES], fr = s.faces[j % FACES], nb = ACROSS[o.lay] >> 1, ny = DOWN[o.lay], w = W / nb / 2, h = H / ny;
      for (let b = 0; b < nb * ny; b++) {
        const cx = b % nb, cy = tdiv(b, nb), a = angle(s, j, cx + cy, lagp);
        if (a <= 0 || a >= 32768 || a >= 16384 !== !!side) continue;
        page(buf, side ? o.px : fr.px, side, a, (cx * 2 + 1) * w, cy * h, w, h);
      }
    }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
// where a point q out from the middle and z up lands on the panel, 256ths of a LED
const seen = (q, z) => tdiv(q * D, D * 256 - z) * 256 + tdiv(((q * D) % (D * 256 - z)) * 256, D * 256 - z);
// One leaf on its way over the seam at column xs, turned by a (32768 is flat on the other side).
function page(buf, px, side, a, xs, y0, w, h) {
  const c = cs(a), si = sn(a), A = (xs - 32) * 256, T = w > 16 ? 640 : 400;
  const dim = 130 + ((iabs(c) * 126) >> 14);
  // the sawn edge: from one face of the glass to the other at the free end
  const eq = A + ((w * c) >> 6), ez = (w * si) >> 6, tq = (T * si) >> 15, tz = (T * c) >> 15;
  const e0 = seen(eq - tq, ez + tz) + 8192, e1 = seen(eq + tq, ez - tz) + 8192, ea = Math.min(e0, e1), eb = Math.max(e0, e1);
  for (let x = 0; x < W; x++) {
    const X = x * 256, over = clip(Math.min(eb, X + 256) - Math.max(ea, X), 0, 256); // how much of this LED the edge covers
    const q = X + 128 - 8192, den = (D * c + ((q * si) >> 8)) >> 6;
    let u = iabs(den) < 40 ? -1 : tdiv((q - A) * D * 256, den); // how far along the leaf, 256ths of a LED
    if (u >= w * 256) u = -1;
    if (u < 0 && !over) continue;
    const z = u < 0 ? ez : (u * si) >> 14, k = 4096 - tdiv(z * 16, D);
    const e = u < 0 ? (w - 1) * 256 - 1 : clip(u - 128, 0, (w - 1) * 256 - 1);
    const i = e >> 8, f = e & 255, xa = side ? xs - 1 - i : xs + i, xb = side ? xa - 1 : xa + 1;
    const xe = side ? xs - w : xs + w - 1;
    for (let y = 0; y < H; y++) {
      const v = 16384 + (((y * 256 + 128 - 16384) * k) >> 12) - y0 * 256 - 128;
      if (v < -128 || v >= h * 256 - 128) continue;
      const vv = clip(v, 0, (h - 1) * 256 - 1), g = vv & 255, p = (y0 + (vv >> 8)) * W;
      let col = buf[y * W + x];
      if (u >= 0) {
        const gl = clip(90 - (iabs(a - 7000 - (u >> 1) - ((v * 18) >> 8) - (side ? 15000 : 0)) >> 4), 0, 90);
        col = between(px[p + xa], px[p + xb], px[p + W + xa], px[p + W + xb], f, g, (glass(x, y) * (dim + gl * 2)) >> 8);
      }
      if (over) col = mix(col, lit(mix(px[p + xe], 0x80ffd8, 60), 330), over > 255 ? 256 : over);
      buf[y * W + x] = col;
    }
  }
}
