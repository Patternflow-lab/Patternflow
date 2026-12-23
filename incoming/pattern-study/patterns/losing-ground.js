// ===== Patternflow pattern =====
// Title:   Losing Ground
// Family:  apparentmotion
// Idea:    A garden of blooms climbs the panel without end and gets nowhere: light only runs through each rim in order, which the eye takes for going, and all the while the whole garden is slipping slowly down.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: motion without movement (William Freeman, Edward Adelson and David Heeger, 1991), reversed phi (Stuart Anstis, 1970)
// Round:   674
// ===============================
// @matrix 64x128
// @knobs Going=-1..1, Blooms=0..4, Quarrel=-1..1, Truth=-1..1
//
// Knob 1: Going. Where they seem to be going while they stay: up at 0, round and round half way to either side, toward you at 1 and away from you at -1.
// Knob 2: Blooms. How many: one that fills the panel at 0, about a dozen at 2, a bed of sixty at 4.
// Knob 3: Quarrel. Who disagrees: nobody at 0, every other bloom goes against its neighbours at 1, and at -1 they are of one mind and pass the light on from bloom to bloom.
// Knob 4: Truth. What they are really doing: falling fast at -1, slipping an LED a second at 0, and truly climbing at 1.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MOST = 80; // blooms
const BINS = 128; // steps round one petal
const KINDS = [ // how a bloom's outline runs: 0 soft, 1 round petals, 2 points, 3 square teeth; how many of them; how deep, 256 for not at all
  [1, 5, 150], [1, 6, 165], [1, 8, 185], [2, 5, 130], [0, 5, 160], [0, 7, 180], [3, 8, 195], [1, 11, 205], [0, 3, 190], [0, 4, 185], [2, 8, 170], [3, 6, 180],
  [0, 3, 214], [0, 4, 222], [0, 5, 224], [1, 5, 205], // these four are for hearts, and with the last for the smallest
  [0, 5, 180],
];
const PETALS = 12;
const FILMS = 8; // pictures of the bed kept, an eighth of an LED apart
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const SIN8 = SIN.map((v) => v >> 6);
const ATAN = new Int32Array(513), SEC = new Int32Array(513); // by the short side over the long, 512 for as long: the angle, 4096 to the turn, and how much longer the slant is, Q14
for (let i = 0, a = 0; i <= 512; i++) {
  while (a < 512 && SIN[(a >> 2) & 1023] * 512 < SIN[((a >> 2) + 256) & 1023] * i) a++;
  ATAN[i] = a;
  SEC[i] = isqrt((262144 + i * i) * 1024);
}
const REC = Int32Array.from({ length: 704 }, (_, i) => tdiv(2097152, i * 16 + 15)); // one over the long side
const CIRC = Int32Array.from({ length: 65 }, (_, i) => isqrt(65536 - i * i * 16)); // half as wide as a circle is there
// round one petal: how far out the rim is, Q12 of the bloom, how squarely it faces out, Q8, and how far it is turned from that, 1024 to the turn
const OUT = new Int32Array(KINDS.length * BINS), SQUARE = new Int32Array(KINDS.length * BINS), TURNED = new Int32Array(KINDS.length * BINS);
KINDS.forEach(([type, m, deep], k) => {
  const V = new Int32Array(BINS);
  for (let i = 0; i < BINS; i++) {
    const c = SIN[(i * 8 + 256) & 1023], h = iabs(SIN[(i * 4 + 256) & 1023]); // one at the tip of a petal
    const f = type === 0 ? (c + 16384) >> 3 : type === 1 ? isqrt(h * 1024) : type === 2 ? iabs(i - 64) * 64 : clip(2048 + (c >> 2), 0, 4096);
    V[i] = deep * 16 + ((f * (256 - deep)) >> 8);
  }
  for (let i = 0; i < BINS; i++) {
    const at = (j) => (V[(i + j - 2) & 127] + V[(i + j - 1) & 127] + V[(i + j) & 127] * 2 + V[(i + j + 1) & 127] + V[(i + j + 2) & 127]) / 6 | 0;
    const v = at(0), slope = clip(tdiv(m * (at(3) - at(-3)) * 870, v), -900, 900), s = iabs(slope), off = (s <= 256 ? ATAN[s * 2] : 1024 - ATAN[tdiv(131072, s)]) >> 2;
    OUT[k * BINS + i] = v;
    SQUARE[k * BINS + i] = Math.max(tdiv(65536, isqrt(65536 + slope * slope)), 200); // or a rim would leak along the valley between two petals
    TURNED[k * BINS + i] = slope < 0 ? off : -off;
  }
});
const ENV = new Int32Array(96); // how much of an LED is rim, 31 for all, by how far it is from the line, 32 to a rim's width
for (let i = 0; i < 84; i++) {
  const q = 256 - tdiv(i * i * 256, 84 * 84);
  ENV[i] = Math.min((((q * q * q) >> 16) * 345) >> 8, 255) >> 3;
}
const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const ease = (k) => (k * k * (768 - 2 * k)) >> 16; // 0 to 256
const LIGHTS = [ // the light in a rim, a quarter of its round apart: brightest, falling, darkest, rising
  [0xfffae1, 0xff2878, 0x0a0228, 0x00aaff],
  [0xfff0a0, 0xff6a10, 0x18021c, 0x8a3cff],
  [0xe6fff0, 0x00c896, 0x04102c, 0xff3c96],
  [0xffe6fa, 0xb43cff, 0x0c0420, 0xff8c1e],
  [0xf0ffff, 0x1e8cff, 0x140018, 0xff3246],
  [0xfffff0, 0xffb400, 0x061418, 0x00c8c8],
];
const RIM = new Uint32Array(LIGHTS.length * 256);
LIGHTS.forEach((L, j) => {
  for (let i = 0; i < 256; i++) RIM[j * 256 + i] = mix(L[i >> 6], L[((i >> 6) + 1) & 3], ease((i & 63) * 4));
});
const PLACES = [ // what the garden passes through: the ground, four colours of petals, two for a heart, and two lights
  [0x1a0a5a, 0xff9600, 0xff4632, 0x7a3cff, 0x00be82, 0xffebbe, 0xffc828, 0, 1],
  [0x00405e, 0xffc832, 0xff5a96, 0x00a0dc, 0xf0f0d2, 0xff3c50, 0x6e28be, 0, 4],
  [0x5a0a46, 0x00b4b4, 0xffaa1e, 0xff3c78, 0x5a50ff, 0xfff0c8, 0x28e6b4, 2, 5],
  [0x0a4632, 0xff6e96, 0xffdc46, 0xe63228, 0x3cb4ff, 0x46145a, 0xfff5dc, 1, 3],
  [0x6e1e0a, 0x1ec8dc, 0xffd250, 0xff5082, 0x2850c8, 0xfff0d2, 0x500a3c, 5, 0],
  [0x0a1e6e, 0xff5a28, 0xb4e632, 0xff82c8, 0x00c8b4, 0xffe67a, 0xf03c5a, 4, 2],
];
const HIGH = 110 * 256; // from one place to the next

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return Math.floor(((s.rs >>> 16) * n) / 65536);
}
const newState = () => ({
  rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 512, k3: 0, k4: 15, kb: 512, alt: 0, all: 0, slip: 0, beat: 0, fill: 0, next: 900, turn: 240, one: -1, fold: 0,
  wc: 256, wp: 0, ws: 0, pos: 0, film: -1, scan: 0, roll: 0, d1: 0, d3: 0, stirred: false,
  B: Array.from({ length: MOST }, () => ({ on: false, x: 0, y: 0, full: 0, open: 0, a: 0, b: 0, c: 0, rot: 0, own: 0, turn: 0, light: 0, ph: 0, pace: 0, spin: 0, old: 0 })),
  map: new Uint32Array(N * FILMS), tint: new Uint32Array(MOST * 48 + H), pow: new Int32Array(W), who: new Uint8Array(W), turned: new Int32Array(256), looks: [],
  good: new Uint8Array(H), // which of the films are right on each row, a bit for each
});

const apart = (a, b) => iabs((a >> 16) - (b >> 16)) + iabs(((a >> 8) & 255) - ((b >> 8) & 255)) + iabs((a & 255) - (b & 255));
// a bloom's colours, sixteen steps from its middle out
function paint(s, i) {
  const b = s.B[i], P = PLACES[place(s, b.y)], u = rnd(s, 4), v = (u + 1 + rnd(s, 3)) & 3, T = [P[1 + u], P[1 + v], P[5 + rnd(s, 2)]];
  const off = (l) => apart(T[0], LIGHTS[l][1]) + apart(T[0], LIGHTS[l][3]);
  b.light = off(P[7]) + rnd(s, 200) > off(P[8]) + rnd(s, 200) ? P[7] : P[8];
  for (let j = 0; j < 16; j++) {
    for (let p = 0; p < 2; p++) s.tint[i * 48 + p * 16 + j] = mix(mix(P[0], T[p], 130), mix(T[p], 0xffffff, 30), j * 17);
    s.tint[i * 48 + 32 + j] = mix(mix(T[2], 0xffffff, 120), T[2], Math.min(j * 40, 256)); // a heart is lightest in its middle
  }
}
const place = (s, y) => clip(tdiv(wrap(s.alt - y), HIGH), 0, PLACES.length - 1);
const wrap = (v) => { const m = HIGH * PLACES.length; v %= m; return v < 0 ? v + m : v; };
function dress(s, i) {
  const b = s.B[i];
  b.a = b.full > 2350 ? rnd(s, PETALS) : PETALS + rnd(s, 5);
  b.b = b.full > 6400 ? rnd(s, PETALS) : PETALS + rnd(s, 4);
  b.c = PETALS + rnd(s, 4);
  b.rot = rnd(s, 4096);
  b.ph = rnd(s, 65536);
  b.pace = 232 + rnd(s, 48);
  paint(s, i);
}
// how big they grow, 256ths of an LED: from and to
const LEAST = [7800, 5600, 3700, 2300, 1500], WIDEST = [9200, 7400, 6000, 3900, 2500];
const size = (s, T) => { const j = Math.min(s.kb >> 8, 3), f = s.kb - j * 256; return (T[j] * (256 - f) + T[j + 1] * f) >> 8; };
function put(s, x, y, r) {
  for (let i = 0; i < MOST; i++) if (!s.B[i].on) {
    const b = s.B[i];
    b.on = true, b.old = 0, b.x = x, b.y = y, b.full = r, b.open = 0;
    let near = 1 << 30, own = 0;
    for (const q of s.B) if (q.on && q !== b) {
      if (q.old) { // one of the last bed makes room
        const dx = (q.x - x) >> 4, dy = (q.y - y) >> 4, m = (q.full + r) >> 4;
        if (iabs(dx) < m && iabs(dy) < m && dx * dx + dy * dy < m * m) q.old = 2;
        continue;
      }
      const d = iabs(q.x - x) + iabs(q.y - y) - q.full;
      if (d < near) near = d, own = q.own ^ 1;
    }
    b.own = own;
    b.turn = tdiv(wrap(s.alt - y) & 16383, 64) ^ 255; // when the light would get to it, if they passed it on
    dress(s, i);
    return;
  }
  for (const b of s.B) if (b.old) b.old = 2; // no more can be kept: what is left of the last bed folds
}
// the next one off the top (up is 1) or off the foot (-1) of the panel, let down on the ones there until it touches
function sow(s, up, tries) {
  const lo = size(s, LEAST), hi = size(s, WIDEST);
  let by = -(1 << 30), bx = 0, br = 0;
  for (let k = 0; k < tries; k++) {
    const r = lo + rnd(s, hi - lo), x = rnd(s, 72 * 256) - 4 * 256;
    let y = (H + 20) * 256; // measured in from the side they come from
    for (const q of s.B) if (q.on && !q.old) {
      const d = iabs(q.x - x) >> 4, m = (r + q.full + 60) >> 4;
      if (d < m) y = Math.min(y, (up > 0 ? q.y : H * 256 - q.y) - isqrt(m * m - d * d) * 16);
    }
    if (y + (r >> 2) > by) by = y + (r >> 2), bx = x, br = r;
  }
  by -= br >> 2;
  if (by < -(hi + 5000)) return false;
  put(s, bx, up > 0 ? by : H * 256 - by, br);
  return true;
}
// and a small one where there is room between
function pip(s, y0, y1) {
  for (let k = 0; k < 3; k++) if (seed(s, y0, y1)) return;
}
function seed(s, y0, y1) {
  const x = rnd(s, W * 256), y = y0 + rnd(s, y1 - y0);
  let room = Math.max(size(s, LEAST) >> 1, 1900);
  for (const q of s.B) if (q.on && !q.old) {
    const dx = (q.x - x) >> 4, dy = (q.y - y) >> 4, m = (q.full + 1150) >> 4;
    if (iabs(dx) > 420 || iabs(dy) > 420) { if (iabs(dx) - (q.full >> 4) < 130 && iabs(dy) - (q.full >> 4) < 130) return false; continue; }
    if (dx * dx + dy * dy < m * m) return false;
    room = Math.min(room, isqrt(dx * dx + dy * dy) * 16 - q.full);
  }
  put(s, x, y, room);
  return true;
}
function plant(s) {
  s.kb = s.k2;
  for (let k = 0; k < MOST - 8 && sow(s, 1, 24); k++);
  for (let k = 0; k < 160; k++) pip(s, -20 * 256, (H + 10) * 256);
}
function tick(s) {
  const t = s.t;
  // now and then the light stands still in every rim, and then it shows that they are slipping
  s.beat++;
  if (s.beat > s.next) s.beat = 0, s.next = 1500 + rnd(s, 1500);
  const hold = s.beat < 150 ? 256 - ease(clip(iabs(s.beat - 75) * 8 - 340, 0, 256)) : 0;
  const k = s.k4, truth = k < 0 ? -256 + k * 8 : -256 + k * 9; // 256ths of an LED a second
  const v = truth + tdiv(clip(truth, -256, 256) * hold, 90);
  s.slip += v;
  const step = tdiv(s.slip, 60);
  s.slip -= step * 60;
  s.alt = wrap(s.alt - step);
  // the films roll with the bed, and the row that comes in is new to all of them
  const was = s.pos >> 8;
  s.pos = (s.pos - step) & (H * 256 - 1);
  const rolled = s.pos >> 8 !== was;
  if (rolled) s.good[(step < 0 ? -(s.pos >> 8) : H - 1 - (s.pos >> 8)) & 127] = 0;
  for (let i = 0; i < 6 && s.film >= 0; i++) s.good[s.roll] &= ~(1 << s.film), s.roll = (s.roll + 1) & 127; // and in time each row is looked at again
  // where they seem to be going
  const g = clip(s.k1 + ((SIN[(t >> 2) & 1023] * 13) >> 14) + ((SIN[((t * 5) >> 5) & 1023] * 13) >> 14), -256, 256) * 2, a = iabs(g), sg = g < 0 ? -1 : 1;
  s.wc = Math.max(256 - a, 0);
  s.wp = sg * (a < 256 ? a : 512 - a);
  s.ws = sg * Math.max(a - 256, 0);
  const run = (1420 * (256 - hold)) >> 8;
  s.all = (s.all + run) & 65535;
  for (let i = 0; i < MOST; i++) {
    const b = s.B[i];
    if (!b.on) continue;
    b.y -= step;
    if (b.y - b.full > (truth < 0 ? H + 8 : H + 40) * 256 || b.y + b.full < (truth < 0 ? -40 : -8) * 256) { b.on = false; if (s.one === i) s.one = -1; continue; }
    if (b.old > 1) {
      stir(s, b, Math.max(b.open - 24, 0));
      if (!b.open) { b.on = false; continue; }
    } else if (s.one !== i && b.open < 256) stir(s, b, Math.min(b.open + 8, 256));
    b.ph = (b.ph + ((run * b.pace) >> 8)) & 65535;
    // those who go round enough have the light run round them: one after another as the knob turns
    const o = odd(s, b), round = (s.wp * SIN8[(o + 256) & 1023] + s.ws * SIN8[o]) >> 8, spin = iabs(round) > 96 + (b.pace - 232) * 2 ? (round < 0 ? -1 : 1) : 0;
    if (spin !== b.spin) b.spin = spin, stir(s, b, b.open);
  }
  // one of them folds and opens as another
  if (s.one >= 0) {
    const b = s.B[s.one];
    s.fold++;
    if (s.fold === 40) dress(s, s.one);
    stir(s, b, s.fold < 40 ? 256 - ease(tdiv(s.fold * 256, 40)) : ease(tdiv((s.fold - 40) * 256, 50)));
    if (s.fold >= 90) s.one = -1;
  } else if (--s.turn <= 0 && s.beat > 150 && s.beat < s.next - 90) { // but not while the light stands still
    s.turn = 100 + rnd(s, 160);
    const i = rnd(s, MOST);
    if (s.B[i].on && s.B[i].open === 256) s.one = i, s.fold = 0;
  }
  const up = truth < 0 ? 1 : -1;
  if (s.kb !== s.k2) { // the bed is dug over from the far side on: these fold as others open
    s.kb = s.k2;
    s.one = -1;
    s.fill = 1;
    for (const b of s.B) if (!b.old) b.old = 1;
  }
  if (s.fill === 1) {
    if (!sow(s, up, 10)) {
      s.fill = 2;
      for (const b of s.B) if (b.old) b.old = 2;
    }
  }
  else if (s.fill) pip(s, 0, H * 256), s.fill = s.fill < 50 ? s.fill + 1 : 0;
  else {
    if ((t & 7) === 0) sow(s, up, 10);
    if (rolled) truth < 0 ? pip(s, -16 * 256, -8 * 256) : pip(s, (H + 8) * 256, (H + 16) * 256); // where no more of the big ones will come
  }
  s.t = (t + 1) >>> 0;
}
const odd = (s, b) => (b.own && s.k3 > 0 ? s.k3 * 2 : 0); // those who disagree have turned off the way the others go
// where a bloom opens or folds no film is right any more
function stir(s, b, open) {
  const r = ((b.full * Math.max(open, b.open)) >> 8) + 2200, y1 = Math.min((b.y + r) >> 8, H - 1);
  b.open = open;
  for (let y = Math.max((b.y - r) >> 8, 0); y <= y1; y++) s.good[(y - (s.pos >> 8)) & 127] = 0, s.stirred = true;
}
// a bloom as it looks now
function aspect(s, b, i) {
  const r = (b.full * b.open) >> 8;
  if (!b.on || r < 200) return;
  const wide = clip(tdiv(r, 11), 300, 720), reach = (wide * 5) >> 1, halo = r + reach;
  if (b.y + halo < -256 || b.y - halo > H * 256 + 256) return;
  const hh = halo >> 4, parts = r > 6400 ? 3 : r > 2350 ? 2 : 1, rb = (r * (parts > 2 ? 160 : 116)) >> 8, rc = (r * 76) >> 8;
  s.looks.push({
    i, x: b.x, y: b.y, r, halo, hh, ih: tdiv(262144, hh), rr: (r >> 4) * (r >> 4), iw: tdiv(65536, wide), ir: tdiv(1048576, r), parts, rb, rc,
    odd: odd(s, b), spin: b.spin * parts * 256, // the wider, the more often the light is met on the way round
    A: b.a * BINS, B: b.b * BINS, C: b.c * BINS, ma: KINDS[b.a][1], mb: KINDS[b.b][1], mc: KINDS[b.c][1], ra: b.rot,
    inner: ((r * KINDS[b.a][2]) >> 8) - reach, middle: rb + reach, outer: rc + reach, // the outer line is looked for out from here, and the other two in from there
  });
}
// up to `most` rows of a film that are not right, looked at again: whose each LED is, how much of it is rim, and how far along in its round the light is there
function survey(s, f, most) {
  const { map, pow, who, good, looks, turned, wc } = s, top = s.pos >> 8, lag = (s.pos & 255) - f * 32;
  for (let j = 0; j < H && most > 0; j++) {
    const y = s.scan, row = (y - top) & 127;
    s.scan = (y + 1) & 127;
    if ((good[row] >> f) & 1) continue;
    good[row] |= 1 << f;
    most--;
    const yy = y * 256 + 128 + lag, bare = MOST * 48 + row, M = f * N + row * W;
    // the ground
    const alt = wrap(s.alt + 128 - yy), at = tdiv(alt, HIGH);
    s.tint[bare] = mix(PLACES[at][0], PLACES[(at + 1) % PLACES.length][0], ease(tdiv((alt - at * HIGH) >> 3, 14)));
    // whose
    pow.fill(1 << 30);
    who.fill(255);
    for (let i = 0; i < looks.length; i++) {
      const k = looks[i], dy = yy - k.y;
      if (iabs(dy) >= k.halo) continue;
      const dd = dy >> 4, half = (k.hh * CIRC[Math.min((iabs(dd) * k.ih) >> 12, 64)]) >> 4;
      const x0 = Math.max((k.x - half + 127) >> 8, 0), x1 = Math.min((k.x + half + 128) >> 8, W);
      for (let x = x0; x < x1; x++) {
        const dx = (x * 256 + 128 - k.x) >> 4, q = dx * dx + dd * dd - k.rr;
        if (q < pow[x]) pow[x] = q, who[x] = i;
      }
    }
    // and how it looks there
    for (let x = 0; x < W; x++) {
      if (who[x] === 255) { map[M + x] = bare; continue; }
      const k = looks[who[x]], dx = x * 256 + 128 - k.x, dy = yy - k.y;
      // how far from its middle, and round it
      const ax = iabs(dx), ay = iabs(dy), big = Math.max(ax, ay), e0 = (Math.min(ax, ay) * REC[big >> 4]) >> 12, far = (big * SEC[e0]) >> 14;
      let a = ax < ay ? 1024 - ATAN[e0] : ATAN[e0];
      if (dx < 0) a = 2048 - a;
      if (dy < 0) a = 4096 - a;
      // the nearest of its lines, of those that can be near
      let u = k.A, d = -(1 << 20), tint = k.i * 48;
      if (k.parts === 1 || far > k.inner) {
        u = k.A + (((a * k.ma + k.ra) >> 5) & 127);
        d = ((far - ((k.r * OUT[u]) >> 12)) * SQUARE[u]) >> 8;
        if (d >= 0) tint = bare;
      }
      if (k.parts > 1 && far < k.middle) {
        const v = k.B + (((a * k.mb + k.ra * 3) >> 5) & 127), e = ((far - ((k.rb * OUT[v]) >> 12)) * SQUARE[v]) >> 8;
        if (e < 0) tint = k.i * 48 + (k.parts > 2 ? 16 : 32);
        if (iabs(e) < iabs(d)) d = e, u = v;
      }
      if (k.parts > 2 && far < k.outer && far < k.middle) {
        const v = k.C + (((a * k.mc + k.ra * 5) >> 5) & 127), e = ((far - ((k.rc * OUT[v]) >> 12)) * SQUARE[v]) >> 8;
        if (e < 0) tint = k.i * 48 + 32;
        if (iabs(e) < iabs(d)) d = e, u = v;
      }
      if (tint !== bare) tint += Math.min((far * k.ir) >> 16, 15);
      const e = (d * k.iw) >> 8, n = ENV[Math.min(iabs(e) >> 3, 95)];
      if (n) {
        const face = TURNED[u] - k.odd, go = k.spin ? 120 : clip(turned[(face >> 2) & 255] - ((wc * SIN8[((a >> 2) + face) & 1023]) >> 8), -170, 170); // how far it goes the way it faces; round and round it is a spiral
        tint = (tint | (k.i << 25) | (n << 20) | ((e * go * -6 - k.spin * a) & 0xff000)) >>> 0;
      }
      map[M + x] = tint;
    }
  }
  return most;
}
// which film to show, and what of the films there is time to put right
function develop(s) {
  for (let i = 0; i < 256; i++) s.turned[i] = (s.ws * SIN8[(i * 4 + 256) & 1023] + s.wp * SIN8[i * 4]) >> 8;
  s.looks.length = 0;
  s.B.forEach((b, i) => aspect(s, b, i));
  const bad = new Int32Array(FILMS), want = (s.pos >> 5) & 7;
  for (let y = 0; y < H; y++) for (let f = 0; f < FILMS; f++) bad[f] += ((s.good[y] >> f) & 1) ^ 1;
  let most = 56;
  if (s.film < 0 || bad[want] <= 88) s.film = want, most = H; // it can be right in one go; or else the last one stays, and is put right as far as there is time
  most = survey(s, s.film, most);
  if (s.stirred || most <= 0) return;
  // there is time for some of another: the one that wants the least, or the next
  let next = -1;
  for (let i = 1; i < FILMS; i++) {
    const f = (want + i) & 7;
    if (f !== s.film && bad[f] && (next < 0 || bad[f] < bad[next])) next = f;
  }
  if (next >= 0) survey(s, next, 20);
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.k2 = clip(Math.floor(kv[1] * 256), 0, 1024);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.t = rnd(s, 65536);
    s.beat = 200;
    s.alt = rnd(s, PLACES.length) * HIGH + 60 * 256;
    plant(s);
    for (const b of s.B) b.open = 256;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.stirred = false;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
  if (s.d1 !== s.k1 || s.d3 !== Math.max(s.k3, 0)) s.d1 = s.k1, s.d3 = Math.max(s.k3, 0), s.good.fill(0);
  develop(s);
}
export function draw(display, params) {
  const s = params.st, { map, tint, B } = s, pass = Math.max(-s.k3, 0), at = new Int32Array(128);
  // when it is whose turn: each in its own time, or one after another up the garden
  for (let i = 0; i < MOST; i++) {
    const b = B[i], own = b.ph >> 8, one = (s.all >> 8) + b.turn;
    at[i] = own + (((((one - own) << 24) >> 24) * pass) >> 8);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0, p = s.film * N + ((y - (s.pos >> 8)) & 127) * W; x < W; x++, p++) {
      const q = map[p], n = (q >>> 20) & 31, b = B[q >>> 25];
      let c = tint[q & 4095];
      if (n) {
        const l = RIM[b.light * 256 + ((((q >> 12) & 255) + at[q >>> 25]) & 255)];
        c = n < 31 ? mix(c, l, n * 8 + (n >> 2)) : l;
      }
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
}
