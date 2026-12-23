// ===== Patternflow pattern =====
// Title:   Say When
// Family:  waterlens
// Idea:    A glass of water is a lens that swaps left and right, so as it fills, whatever goes by behind it turns round and walks the other way, but only as far up as the water has come.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: refraction through a cylinder of water (Snell's law), the arrow that turns round behind a glass
// Round:   677
// ===============================
// @matrix 64x128
// @knobs Behind=-1..1, Glasses=1..5, When=-1..1, Belly=-1..1
//
// Knob 1: Behind. How far behind the glasses the picture goes by: right against them at -1, where water only makes it wide, far enough at 0 to come out turned round at its own size, and so far at 1 that two or three ducks fit side by side in one glass.
// Knob 2: Glasses. How many stand on the counter: one big one at 1, two at 2, five tall thin ones at 5.
// Knob 3: When. How soon they say when: before a drop is poured at -1, each at a height of its own at 0, not until the brim at 1.
// Knob 4: Belly. What they are like: pinched in the waist at -1, straight at 0, round on a stem at 1.

const W = 64, H = 128, FLOOR = 118; // the counter begins there
const TICK = 16667; // 60 ticks a second
const AHEAD = 96 * 256; // how much of the picture is ready before it comes in on the left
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
const CIRC = Int32Array.from({ length: 129 }, (_, i) => isqrt(65536 - i * i * 4)); // half as wide as a circle is there, Q8
// A ray that comes in u of the way out from the middle of a round glass of water leaves it turned by twice what each side
// bends it: it meets a picture D behind the middle at R * NEAR - D * FAR. Both Q10, by 2048ths of the way out.
const NEAR = new Int32Array(2048), FAR = new Int32Array(2048), MID = new Int32Array(129); // and MID for a thing that stands in the water, in the middle
for (let i = 0, n0 = 0, f0 = 0; i <= 128; i++) {
  const u = i * 128, ca = isqrt(268435456 - u * u), sb = (u * 3) >> 2, cb = isqrt(268435456 - sb * sb); // water bends by 4/3
  const s = (u * cb - ca * sb) >> 14, c = (ca * cb + u * sb) >> 14, turn = 16384 - ((s * s) >> 13);
  const n = tdiv(u * 1024, turn), f = tdiv(((s * c) >> 13) * 1024, turn);
  for (let k = 0; i && k < 16; k++) NEAR[i * 16 - 16 + k] = (n0 * (16 - k) + n * k) >> 4, FAR[i * 16 - 16 + k] = (f0 * (16 - k) + f * k) >> 4;
  n0 = n, f0 = f;
  MID[i] = (u - tdiv(ca * s, c)) >> 4;
}
// a glass from its rim to its foot, 255 for as wide as it gets: pinched, straight, round on a stem; and where the water starts, 256 for the foot
const SHAPES = [
  [238, 246, 240, 222, 194, 166, 146, 138, 142, 158, 182, 208, 230, 246, 255, 252, 246],
  [255, 254, 253, 252, 251, 249, 247, 245, 243, 241, 239, 237, 235, 233, 231, 229, 227],
  [186, 204, 222, 238, 250, 255, 252, 240, 218, 182, 130, 70, 34, 26, 26, 26, 26],
];
const DEEP = [246, 248, 180];
const SIDE = SHAPES.map((S) => { // the same in 129 steps, Q4, with the corners taken off
  let v = Int32Array.from({ length: 129 }, (_, i) => { const j = i >> 3, f = i & 7; return (S[j] * (8 - f) + S[Math.min(j + 1, 16)] * f) * 2; });
  for (let n = 0; n < 3; n++) v = v.map((_, i) => tdiv(v[Math.max(i - 2, 0)] + v[Math.max(i - 1, 0)] + v[i] + v[Math.min(i + 1, 128)] + v[Math.min(i + 2, 128)], 5));
  if (S[16] < 99) for (let i = 0; i < 5; i++) v[124 + i] = [900, 2100, 2900, 3200, 3300][i]; // a foot under the stem
  return v;
});
const WIDE = [0, 26 * 256, 3860, 2520, 1860, 1480]; // the widest a glass gets, by how many there are
const DRINKS = [0x8cdcff, 0x8cdcff, 0xff78a0, 0xbeff5a, 0xffb43c, 0xbe96ff]; // what is in it: mostly water
const COUNTER = 0x1c0c34;
// what goes by: the ground, and three colours on it; the first and the last stand out from the ground, the middle one does not. Eight by night, four by day
const INKS = [
  [0x080f36, 0xff6414, 0x0046aa, 0xfff0d2],
  [0x0c0616, 0xffd21e, 0x5a1e96, 0x28dcf0],
  [0x2d0736, 0xff468c, 0x6414a0, 0xffe650],
  [0x00362d, 0xbef01e, 0x007850, 0xffa0be],
  [0x360317, 0xffb41e, 0xa0143c, 0xb4ffeb],
  [0x001236, 0x32c8ff, 0x0a3c82, 0xff3c28],
  [0x002d36, 0xff7864, 0x00707a, 0xfff5c8],
  [0x1e0c00, 0xff5a00, 0x7a3200, 0x50f0a0],
  [0xffc814, 0x1e0a32, 0xfff8e6, 0xaa0f32],
  [0xff321e, 0x14081e, 0xffe6be, 0x281482],
  [0x32b4ff, 0x0a1e64, 0xffffff, 0xb4141e],
  [0xff8cb4, 0x500a28, 0xfff0dc, 0x00643c],
];
const MOTIFS = 10, BUBBLES = 24, MOST = 8;

const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return Math.floor(((s.rs >>> 16) * n) / 65536);
}

// ---- the picture that goes by ------------------------------------------------
const oval = (u, v, a, b) => { u = tdiv(u * 128, a), v = tdiv(v * 128, b); return u * u + v * v < 16384; };
// which ink: u to the right, v down, eighths of an LED; every one of them faces right
function motif(kind, u, v) {
  if (kind === 0) return ((u + v) >> 7) & 3; // stripes
  if (kind === 1) return ((u + iabs((v & 511) - 256)) >> 7) & 3; // chevrons, two rows
  if (kind === 2) return ((u + iabs((v & 1023) - 512)) >> 7) & 3; // one row
  if (kind === 3) { // pennants
    const odd = ((u >> 8) + (v >> 8)) & 1;
    return iabs((v & 255) - 128) * 2 + (u & 255) < 250 ? (odd ? 1 : 3) : odd ? 0 : 2;
  }
  if (kind === 4) { // quarter rounds
    const a = u & 255, b = 255 - (v & 255), r = a * a + b * b;
    return r < 7056 ? 3 : r < 27556 ? 2 : r < 61504 ? 1 : 0;
  }
  if (kind === 5) { // trucks
    const row = v >> 8, a = ((u + (row & 1) * 192) % 384) - 192, b = (v & 255) - 128, main = row & 1 ? 1 : 3;
    for (let w = -94; w < 180; w += 188) if (oval(a - w, b - 66, 40, 40)) return oval(a - w, b - 66, 29, 29) ? 4 - main : 0;
    if (b > 98) return 2;
    if (a > -152 && a < 44 && b > -92 && b < 66) return main;
    if (a > 56 && b < 66 && b > -40 && a < 148 + (b < 6 ? (b - 6) >> 1 : 0)) return a > 88 && a < 126 + (b >> 1) && b > -24 && b < 8 ? 0 : 4 - main;
    return 0;
  }
  if (kind === 6) { // fish
    const row = v >> 8, a = ((u + (row & 1) * 192) % 384) - 212, b = (v & 255) - 128, main = row & 1 ? 1 : 3;
    if (oval(a, b, 124, 84)) {
      if (oval(a - 72, b + 18, 15, 15)) return 0;
      return iabs(a - 26 + ((b * b) >> 8)) < 13 ? 0 : main;
    }
    const t = -100 - a; // tail
    return t > 0 && t < 88 && iabs(b) < 14 + ((t * 3) >> 2) && iabs(b) > ((t - 56) * 2) ? 4 - main : 0;
  }
  if (kind === 7) { // ducks
    const row = tdiv(v, 144), a = ((u + (row & 1) * 96) % 192) * 2 - 180, b = (v % 144) * 2 - 126, main = row & 1 ? 1 : 3;
    if (oval(a - 66, b + 62, 14, 14)) return 0;
    if (oval(a - 52, b + 56, 62, 60)) return main;
    if (a > 96 && a < 164 && iabs(b + 46) < 26 - ((a - 96) >> 2)) return 4 - main;
    if (b > 0 && oval(a + 6, b - 58, 128, 82)) return oval(a + 26, b - 44, 66, 38) ? 4 - main : main;
    if (a < -60 && a > -140 && b <= 14 && b > -30 - ((a + 60) >> 1) - 60 && b > a + 96) return main;
    return b > 118 && b < 150 + (SIN[tdiv(a * 16, 3) & 1023] >> 11) ? 2 : 0;
  }
  if (kind === 8) { // half rounds
    const odd = ((u >> 8) + (v >> 8)) & 1, a = u & 255, b = (v & 255) - 128;
    return a * a + b * b < 14400 ? (odd ? 1 : 3) : odd ? 0 : 2;
  }
  // sails
  const row = tdiv(v, 200), a = ((u + (row & 1) * 96) % 192) * 2 - 192, b = (v % 200) * 2 - 200;
  if (a < -6 && b < 96 && b > -190 && a > -6 - (((b + 190) * 130) >> 8)) return 3;
  if (a > 8 && b < 96 && b > -120 && a < 8 + (((b + 120) * 100) >> 8)) return 1;
  if (b > 112 && b < 176 && a > -150 + (b - 112) && a < 160 - (b - 112) * 2) return 1;
  return b > 162 + (SIN[tdiv(a * 16, 3) & 1023] >> 11) ? 2 : 0;
}
const REACH = [128, 128, 128, 128, 128, 144, 144, 144, 128, 144]; // how long a piece of each goes before it may change
// one of n out of a bag, and none comes twice before the bag is empty
function pick(s, bag, n, last) {
  if (s[bag] === (1 << n) - 1) s[bag] = last < 0 ? 0 : 1 << last;
  let k = rnd(s, n);
  while ((s[bag] >> k) & 1) k = (k + 1) % n;
  s[bag] |= 1 << k;
  return k;
}
function nextPiece(s) {
  const k = s.nth ? pick(s, "kinds", MOTIFS, s.lastK) : 7; // yellow ducks first
  const night = () => !s.nth ? 1 : pick(s, "nights", 8, s.lastJ < 8 ? s.lastJ : -1);
  let j = (s.nth & 3) === 3 ? 8 + pick(s, "days", 4, -1) : night(); // every fourth by day
  if (j === s.was[k]) { // not in what it wore last time
    const back = j;
    j = night();
    s.nights &= ~(1 << back);
  }
  s.was[k] = j;
  s.kind = s.lastK = k;
  s.lastJ = j;
  s.left = REACH[k] + (rnd(s, 2) || !s.nth ? REACH[k] - 80 : 0);
  s.nth++;
  const I = INKS[j], turn = rnd(s, 2) * 2; // the two that stand out may change places
  s.ink = [I[0], I[1 + turn], I[2], I[3 - turn]];
}
// one more column of it on the left, as the sums of what is to its right
function paintColumn(s) {
  if (!s.left) nextPiece(s);
  s.left--;
  const { sums, cols, ink, kind } = s, x = s.head * 3, x1 = ((s.head + 1) & 255) * 3, u = s.left * 8;
  for (let y = 0; y < H; y++) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < 8; i++) {
      const c = ink[motif(kind, u + ((i & 1) << 2) + 2, y * 8 + (i & 6) + 1)];
      r += c >> 16, g += (c >> 8) & 255, b += c & 255;
    }
    const p = y * 768;
    sums[p + x1] = sums[p + x] + (r >> 3);
    sums[p + x1 + 1] = sums[p + x + 1] + (g >> 3);
    sums[p + x1 + 2] = sums[p + x + 2] + (b >> 3);
    cols[y * 256 + s.head] = rgb((r * 23) >> 8, (g * 23) >> 8, (b * 23) >> 8); // the wall itself is in the shade
  }
  s.head = (s.head + 1) & 255;
  s.ahead += 256;
}

// ---- the glasses ---------------------------------------------------------------
const SLIDE = 54; // ticks to slide one place along
const EASE = new Int32Array(SLIDE + 1); // a quick push and a long glide, Q12
{
  let v = 0, x = 0;
  const at = [0];
  for (let i = 1; i <= SLIDE; i++) v = i <= 10 ? v + 440 : v - 100, x += Math.max(v, 0), at.push(x);
  for (let i = 0; i <= SLIDE; i++) EASE[i] = tdiv(at[i] * 4096, x);
}
const newGlass = () => ({ on: false, x: 0, x1: 0, x2: 0, from: 0, to: 0, p: SLIDE, wait: 0, out: false, r: 0, own: 0, tall: 0, shape: 0, drink: 0, tint: [0, 0, 0], body: 0, fizz: false, straw: 0, up: 0, fall: 0, want: 0, lev: 0, tilt: 0, tv: 0, rip: 0, R: new Int32Array(H + 8), S: new Int32Array(H + 8), top: 0, bot: 0, base: 0, wy: 0 });
const newState = () => ({
  rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 2, k3: 0, k4: 15,
  sums: new Uint16Array(H * 768), cols: new Uint32Array(H * 256), head: 0, ahead: 0, scroll: 0, left: 0, kind: 0, lastK: -1, lastJ: -1, nth: 0, kinds: 1 << 7, nights: 2, days: 0, was: new Int32Array(MOTIFS).fill(-1), ink: [0, 0, 0, 0],
  G: Array.from({ length: MOST }, newGlass), n: 2, phase: 0, hold: 0, side: 1, pg: -1, y0: 0, y1: 0, v0: 0, v1: 0,
  B: Array.from({ length: BUBBLES }, () => ({ on: false, x: 0, y: 0, r: 0, g: 0 })), nb: 0,
  line: new Uint32Array(W), keep: new Uint32Array(W * 12),
  M: new Int32Array(W + 1), F: new Int32Array(W * 3), D: new Uint32Array(W),
});
const place = (n, i) => tdiv((2 * i + 1) * 32 * 4096, n); // Q12
const goal = (s, g) => (s.k3 < 0 ? (g.want * (256 + s.k3)) >> 8 : g.want + (((4096 - g.want) * s.k3) >> 8));
function setGlass(s, g) {
  g.on = true, g.out = false;
  g.own = 240 + rnd(s, 17);
  g.tall = rnd(s, 256);
  g.shape = rnd(s, 120) - 60;
  g.drink = DRINKS[rnd(s, DRINKS.length)];
  g.body = 0;
  for (let i = 0; i < 3; i++) { // it takes some colour out of what comes through, and has a little light of its own
    const c = (g.drink >> (16 - i * 8)) & 255, own = (Math.max(c - 150, 0) * 98) >> 8;
    g.tint[i] = ((256 - (((255 - c) * 90) >> 8)) * (256 - own)) >> 8;
    g.body = (g.body << 8) | own;
  }
  g.fizz = !rnd(s, 3);
  g.straw = !rnd(s, 3) ? 1 - 2 * rnd(s, 2) : 0;
  g.up = 120 * 256, g.fall = 0; // the straw waits above until the glass is poured
  g.want = 3100 + rnd(s, 800);
  g.lev = g.tilt = g.tv = g.rip = 0;
  g.r = (WIDE[s.n] * g.own) >> 8;
}
function send(g, to, wait) {
  g.from = g.x, g.to = to, g.p = 0, g.wait = wait;
}
const spare = (s) => { for (let i = 0; i < MOST; i++) if (!s.G[i].on) return i; return -1; };
const row = (s) => s.G.filter((g) => g.on && !g.out).sort((a, b) => a.to - b.to);
// everybody moves one place along, one goes and an empty one comes
function along(s) {
  s.side = rnd(s, 5) < 3 ? s.side : -s.side; // which side the new one comes from
  const R = row(s), n = s.n, d = -s.side;
  let k = spare(s);
  if (k < 0) return;
  R.forEach((g, i) => {
    const to = i + d, near = s.side > 0 ? i : n - 1 - i;
    if (to < 0 || to >= n) g.out = true, send(g, (d < 0 ? -1 : 1) * 40 * 4096 + 32 * 4096, 0);
    else send(g, place(n, to), near * 5);
  });
  const g = s.G[k];
  setGlass(s, g);
  g.x = g.x1 = g.x2 = (32 + s.side * 62) * 4096;
  send(g, place(n, s.side > 0 ? n - 1 : 0), n * 5 + 6);
  s.pg = k;
  s.phase = 0;
}
// somebody turned the second knob
function recount(s, n) {
  s.n = n;
  const R = row(s);
  while (R.length > n) {
    const g = s.side > 0 ? R.pop() : R.shift();
    g.out = true;
    send(g, (32 + s.side * 72) * 4096, 0);
  }
  while (R.length < n) {
    const k = spare(s);
    if (k < 0) break;
    const g = s.G[k];
    setGlass(s, g);
    g.x = g.x1 = g.x2 = (32 + s.side * (60 + R.length * 8)) * 4096;
    g.lev = goal(s, g);
    if (s.side > 0) R.push(g);
    else R.unshift(g);
  }
  R.forEach((g, i) => send(g, place(n, i), 0));
  s.pg = -1;
  s.phase = 0;
}
function tick(s) {
  s.t = (s.t + 1) & 0xffffff;
  s.scroll = (s.scroll + 47) & 0xffff; // eleven LEDs a second
  s.ahead -= 47;
  while (s.ahead < AHEAD) paintColumn(s);
  let still = true;
  for (let i = 0; i < MOST; i++) {
    const g = s.G[i];
    if (!g.on) continue;
    if (g.wait > 0) g.wait--, still = false;
    else if (g.p < SLIDE) {
      g.p++;
      g.x = g.from + (((g.to - g.from) >> 6) * EASE[g.p] >> 6);
      if (g.p === SLIDE) {
        g.x = g.to;
        if (g.out) { g.on = false; continue; }
      }
      still = false;
    }
    const a = g.x - 2 * g.x1 + g.x2; // water leans back when the glass is pushed and forward when it stops
    g.x2 = g.x1, g.x1 = g.x;
    g.tv += (((-a * 100 - g.tilt) * 7) >> 8) - ((g.tv * 11) >> 8);
    g.tilt += g.tv;
    if (iabs(g.tilt) > 28000) g.tilt = clip(g.tilt, -28000, 28000), g.tv = 0;
    const r = (WIDE[s.n] * g.own) >> 8;
    if (!g.out) g.r += clip(r - g.r, -60, 60);
    if (i !== s.pg || s.phase === 3) { // the rest keep to what they said
      const d = goal(s, g) - g.lev;
      g.lev += clip(d, -48, 48);
      if (g.straw && g.up > 0) {
        const above = g.base - g.up < g.wy;
        g.fall += 24, g.up = Math.max(g.up - g.fall, 0);
        if (above && g.base - g.up >= g.wy) g.rip = 200;
      }
    }
    g.rip -= (g.rip + 31) >> 5;
    if (g.fizz && !((s.t + i * 5) % 14)) bubble(s, i, 30000);
  }
  const g = s.pg < 0 ? null : s.G[s.pg];
  if (s.phase === 0) {
    if (still) s.phase = g && goal(s, g) > g.lev + 40 ? 1 : 3, s.hold = 120 + rnd(s, 140), s.y0 = s.y1 = 0, s.v0 = s.v1 = 300;
  } else if (s.phase === 1) { // pouring
    s.v1 += 26, s.y1 += s.v1;
    if (s.y1 >= g.wy) {
      s.y1 = g.wy;
      g.lev += 10;
      g.rip = Math.min(g.rip + 14, 200);
      if (!(s.t & 3)) bubble(s, s.pg, 9000);
      if (g.lev >= goal(s, g)) s.phase = 2;
    }
  } else if (s.phase === 2) { // when
    s.y1 = g.wy;
    s.v0 += 26, s.y0 += s.v0;
    if (s.y0 >= g.wy) s.phase = 3;
  } else if (--s.hold <= 0) along(s);
  for (const b of s.B) {
    if (!b.on) continue;
    b.y -= 40 + b.r;
    b.x += SIN[(b.y >> 2) & 1023] >> 10;
    if (!s.G[b.g].on || b.y < s.G[b.g].wy + 200) b.on = false;
  }
}
function bubble(s, i, down) {
  const g = s.G[i], b = s.B[s.nb], deep = g.base - g.wy;
  if (deep < 1500) return;
  s.nb = (s.nb + 1) % BUBBLES;
  b.on = true;
  b.g = i;
  b.x = rnd(s, g.r) - (g.r >> 1);
  b.y = g.wy + 400 + rnd(s, Math.min(deep - 800, down));
  b.r = 130 + rnd(s, 110);
}
// how wide a glass is on every row, and how far up or down water throws the picture there
function shapeUp(s, g, far) {
  const k = clip(s.k4 + (((256 - iabs(s.k4)) * g.shape) >> 8), -256, 256), A = SIDE[1], B = SIDE[k < 0 ? 0 : 2], q = iabs(k);
  const tall = 86 + ((g.tall * 20) >> 8) + (s.n === 1 ? 4 : 0);
  g.bot = 117, g.top = 117 - tall;
  const step = tdiv(128 * 256, tall);
  for (let y = g.top, p = 0; y <= g.bot; y++, p += step) {
    const i = Math.min(p >> 8, 127), f = p & 255;
    const a = A[i] * (256 - f) + A[i + 1] * f, b = B[i] * (256 - f) + B[i + 1] * f;
    g.R[y] = (g.r * ((((a >> 8) * (256 - q) + (b >> 8) * q)) >> 8)) >> 12;
  }
  for (let y = g.top; y <= g.bot; y++) {
    const d = g.R[Math.min(y + 2, g.bot)] - g.R[Math.max(y - 2, g.top)]; // four rows' worth
    g.S[y] = clip((((far >> 8) * d) * 24) >> 16, -40, 40);
  }
  const deep = DEEP[1] + (((DEEP[k < 0 ? 0 : 2] - DEEP[1]) * q * q) >> 16);
  g.base = (g.top << 8) + tall * deep;
  const brim = (g.top << 8) + ((g.r * 41) >> 8) + 300;
  g.wy = g.base - (((g.base - brim) >> 4) * g.lev >> 8);
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.k2 = clip(Math.floor(kv[1] + 0.5), 1, 5);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.n = s.k2;
    while (s.ahead < 256 * 256) paintColumn(s);
    s.ahead = AHEAD;
    s.scroll = (s.head * 256 - AHEAD) & 0xffff;
    for (let i = 0; i < s.n; i++) {
      const g = s.G[i];
      setGlass(s, g);
      g.x = g.x1 = g.x2 = g.from = g.to = place(s.n, i);
      g.lev = goal(s, g);
      g.straw = 0; // the first ones are for seeing through
    }
    s.pg = s.n - 1;
    s.G[s.pg].lev = (s.G[s.pg].lev * 11) >> 4;
    s.phase = goal(s, s.G[s.pg]) > 40 ? 1 : 3;
    s.hold = 160;
    s.y1 = 100 * 256;
  } else if (s.k2 !== s.n) recount(s, s.k2);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
  const far = distance(s);
  for (const g of s.G) if (g.on) shapeUp(s, g, far);
}
// from the middle of a glass back to the picture, Q8: a little less than its own radius, four to six times, two and a half more
const BACK = [0, 1000, 1000, 1120, 1300, 1480];
const distance = (s) => (WIDE[s.n] * (s.k1 < 0 ? BACK[s.n] + (((BACK[s.n] - 232) * s.k1) >> 8) : BACK[s.n] + ((s.k1 * 5) >> 1))) >> 8;

// ---- drawing ---------------------------------------------------------------------
// the picture itself
function wall(s, y) {
  const { cols, line } = s, f = s.scroll & 255, p = y * 256, i = (s.scroll >> 8) - 1;
  for (let x = 0; x < W; x++) line[x] = mix(cols[p + ((i - x) & 255)], cols[p + ((i - x + 1) & 255)], f);
}
const at = new Int32Array(3);
// everything between two places in the picture, added up
function upTo(s, p, m) {
  const { sums } = s, i = p + ((m >> 8) & 255) * 3, j = p + (((m >> 8) + 1) & 255) * 3, f = m & 255;
  for (let k = 0; k < 3; k++) at[k] = (sums[i + k] << 8) + ((sums[j + k] - sums[i + k]) & 65535) * f;
}
const SHINE = 0xebf8ff, DARK = 0x141e46;
function glass(s, g, y, far) {
  const { line, M, F, D } = s, cx = g.x >> 4, Y = y * 256 + 128;
  const ryT = (g.r * 41) >> 8, top = g.top << 8;
  let R, foot = 0;
  if (y < g.top) { // the far side of the rim
    const up = top - Y;
    if (up > ryT) return;
    R = (g.R[g.top] * CIRC[tdiv(up * 128, Math.max(ryT, 1))]) >> 8;
  } else if (y > g.bot) {
    const ryB = (g.R[g.bot] * 36) >> 8, dn = Y - (g.bot << 8) - 256;
    if (dn > ryB) return;
    R = (g.R[g.bot] * CIRC[tdiv(dn * 128, Math.max(ryB, 1))]) >> 8;
    foot = 1;
  } else R = g.R[y];
  const xl = Math.max((cx - R - 128 + 255) >> 8, 0), xr = Math.min((cx + R - 128) >> 8, W - 1);
  const Rw = Math.max(R - 300, 64), inv = tdiv(8388608, Rw), ry = (Rw * 41) >> 8;
  const lean = iabs(g.tilt >> 8) * (Rw >> 4) >> 4, thick = s.n > 3 ? 256 : 540;
  const lit = s.n > 3 ? -1 : (cx - ((Rw * 163) >> 8)) >> 8; // a long light down the left of it
  const wet = Y > g.wy - ry - lean - 300 && Y < g.base && g.lev > 0, sure = Y > g.wy + ry + lean + 500;
  const p = clip(y + g.S[clip(y, g.top, g.bot)], 0, H - 1) * 768;
  const sx = strawAt(g, Y), sw = g.r > 5000 ? 420 : 300, straw = g.straw && s.n < 3 && Y < g.base - g.up, sc = (dx) => ((Y + g.up + dx) >> 10 & 1 ? 0xfff5f0 : 0xff1e46);
  const xa = Math.max(((cx - Rw - 128) >> 8) + 1, 0), xb = Math.min((cx + Rw - 129) >> 8, W - 1);
  if (wet && xa <= xb) look(s, g, cx, (Rw + 32) & -64, far, xa, xb); // by quarters of an LED
  for (let x = xl; x <= xr; x++) {
    const dx = x * 256 + 128 - cx, ax = iabs(dx), e = R - ax;
    let c = line[x];
    if (y < g.top) { // only an outline
      const up = top - Y, arc = (ryT * CIRC[Math.min(tdiv(ax * 128, g.R[g.top]), 128)]) >> 8, d = Math.min(e, iabs(arc - up));
      line[x] = d < 260 ? mix(c, SHINE, clip(300 - d, 0, 200)) : c;
      continue;
    }
    const q = Math.min((ax * inv) >> 12, 2047), u = q >> 4, uf = q & 15;
    if (wet && ax < Rw) {
      const arc = (ry * CIRC[u]) >> 8, face = g.wy + ((dx * (g.tilt >> 8)) >> 8) + ((g.rip * SIN[((dx >> 1) - s.t * 24) & 1023]) >> 14), d = Y - face - arc;
      if (sure || d > -128) {
        // the picture through the water: all of it that falls on this LED
        upTo(s, p, M[x]);
        const r = at[0], gg = at[1], b = at[2], up = M[x + 1] > M[x] ? 1 : -1;
        upTo(s, p, M[x + 1]);
        c = rgb(((((at[0] - r) * up & 0xffffff) >> 6) * F[x * 3]) >>> 16, ((((at[1] - gg) * up & 0xffffff) >> 6) * F[x * 3 + 1]) >>> 16, ((((at[2] - b) * up & 0xffffff) >> 6) * F[x * 3 + 2]) >>> 16) + D[x];
        if (straw) { // it stands in the middle, so the water moves it out by a third and makes it as much thicker
          const z = (Rw * MID[u]) >> 10, k = clip(sw + 128 - iabs((dx < 0 ? -z : z) - sx), 0, 256);
          if (k) c = mix(c, sc(dx), k);
        }
        if (!sure && d < 300) c = mix(c, SHINE, clip(330 - d, 0, 210));
      } else {
        if (Y - face + arc > 0) c = mix(c, mix(g.drink, SHINE, 70), 170); // the top of the water
        if (straw) c = mix(c, sc(dx), clip(sw + 128 - iabs(dx - sx), 0, 256));
      }
    } else if (Y >= g.base) c = mix(c, g.lev > 0 ? g.drink : 0xb4dcff, clip(230 - ((Y - g.base) >> 1), 90, 200)); // thick glass at the bottom
    else if (straw && Y < g.wy + 300) c = mix(c, sc(dx), clip(sw + 128 - iabs(dx - sx), 0, 256));
    // the glass itself
    if (e < 256) c = mix(c, SHINE, clip(e + 128, 0, 256) * 200 >> 8);
    else if (e < thick) c = mix(c, DARK, 120);
    else if (x === lit && Y > top + 2000 && Y < g.base - 1200) c = mix(c, SHINE, 170);
    if (y <= g.top + 6) { // the near side of the rim
      const arc = (ryT * CIRC[Math.min(tdiv(ax * 128, R), 128)]) >> 8, d = iabs(arc - (Y - top));
      if (d < 260) c = mix(c, SHINE, clip(300 - d, 0, 200));
    }
    if (foot && Y - (g.bot << 8) > 500) c = mix(c, SHINE, 90);
    line[x] = c;
  }
}
// how far from the middle a straw is on that row
const strawAt = (g, Y) => (g.straw * (((g.r * 140) >> 8) - tdiv(((g.r * 265) >> 8) * ((Y - (g.top << 8)) >> 4), (g.base - (g.top << 8)) >> 4)));
function strawTop(s, g, y) {
  const { line } = s, Y = y * 256 + 128, sx = strawAt(g, Y) + (g.x >> 4), sw = g.r > 5000 ? 420 : 300;
  for (let x = Math.max((sx - sw) >> 8, 0); x <= Math.min((sx + sw) >> 8, W - 1); x++) line[x] = mix(line[x], (Y + g.up + x * 256 + 128 - (g.x >> 4)) >> 10 & 1 ? 0xfff5f0 : 0xff1e46, clip(sw + 128 - iabs(x * 256 + 128 - sx), 0, 256));
}
// where in the picture you look when you look through the water dx from the middle
function through(s, cx, dx, R, inv, far) {
  const q = Math.min((iabs(dx) * inv) >> 12, 2047), off = (R * NEAR[q] - far * FAR[q]) >> 10;
  return s.scroll + 65536 - clip(cx + (dx < 0 ? -off : off), -92 * 256, 156 * 256);
}
// where every LED from xa to xb looks, and how much of each colour comes through: the light spreads the thinner the more
// of the picture falls on one LED, the drink takes some out, and it gets dark near the edge
function look(s, g, cx, R, far, xa, xb) {
  const { M, F, D } = s, inv = tdiv(8388608, R);
  let m = M[xa] = through(s, cx, xa * 256 - cx, R, inv, far);
  for (let x = xa; x <= xb; x++) {
    const dx = x * 256 + 128 - cx;
    let len = through(s, cx, dx + 128, R, inv, far) - m;
    if (iabs(len) < 64) len = len < 0 ? -64 : 64;
    M[x + 1] = m += len;
    const rec = tdiv(4194304, iabs(len)), k = clip((((iabs(dx) * inv) >> 12) - 1500) >> 2, 0, 136);
    for (let i = 0; i < 3; i++) F[x * 3 + i] = Math.min((((rec * g.tint[i]) >> 8) * (256 - k)) >> 8, 65535);
    D[x] = mix(g.body, DARK, k);
  }
}
// the counter: what stands on it upside down, and the light that comes through each drink
function counter(s, y) {
  const { line, keep } = s, dn = y - FLOOR, p = ((FLOOR - 1 - dn) % 12) * W;
  for (let x = 0; x < W; x++) line[x] = mix(COUNTER, keep[p + x], 110 - dn * 8);
  for (const g of s.G) {
    if (!g.on || g.lev <= 0) continue;
    const cx = g.x >> 4, R = g.r + dn * 60, most = (g.lev * (236 - dn * 14)) >> 12, inv = tdiv(65536, R);
    for (let x = Math.max((cx - R) >> 8, 0); x <= Math.min((cx + R) >> 8, W - 1); x++) {
      const e = (Math.max(R - iabs(x * 256 + 128 - cx), 0) * inv) >> 8;
      line[x] = mix(line[x], g.drink, (((e * e) >> 8) * most) >> 8);
    }
  }
}
export function draw(display, params) {
  const s = params.st, { line, keep } = s, far = distance(s);
  const pg = s.pg < 0 ? null : s.G[s.pg], pour = pg && (s.phase === 1 || s.phase === 2);
  for (let y = 0; y < H; y++) {
    const Y = y * 256 + 128;
    if (y < FLOOR) wall(s, y);
    else counter(s, y);
    if (pour && Y > s.y0 && Y < s.y1) { // what is poured
      const w = clip((pg.r * 44) >> 8, 330, 720) - ((y * Math.min(pg.r, 4000)) >> 12), cx = (pg.x >> 4) + (SIN[(y * 14 - s.t * 40) & 1023] >> 8);
      for (let x = Math.max((cx - w) >> 8, 0); x <= Math.min((cx + w) >> 8, W - 1); x++) {
        const dx = x * 256 + 128 - cx, k = clip(w - iabs(dx) + 128, 0, 256);
        line[x] = mix(line[x], dx < -(w >> 2) ? SHINE : dx > w >> 1 ? mix(pg.drink, DARK, 90) : pg.drink, (k * 220) >> 8);
      }
    }
    for (const g of s.G) {
      if (!g.on) continue;
      if (g.straw && s.n < 3 && y >= g.top - 14 - (g.up >> 8) && y < g.top && Y < g.base - g.up) strawTop(s, g, y);
      if (y >= g.top - 6 && y <= g.bot + 3) glass(s, g, y, far);
    }
    for (const b of s.B) {
      if (!b.on || iabs(b.y - Y) >= b.r + 128) continue;
      const cx = (s.G[b.g].x >> 4) + b.x;
      for (let x = Math.max((cx - 400) >> 8, 0); x <= Math.min((cx + 400) >> 8, W - 1); x++) {
        const k = clip(b.r + 100 - iabs(x * 256 + 128 - cx) - (iabs(b.y - Y) >> 1), 0, 200);
        if (k) line[x] = mix(line[x], SHINE, k);
      }
    }
    if (y >= FLOOR - 12 && y < FLOOR) keep.set(line, (y % 12) * W);
    for (let x = 0; x < W; x++) display.setPixel(x, y, line[x] >> 16, (line[x] >> 8) & 255, line[x] & 255);
  }
}
