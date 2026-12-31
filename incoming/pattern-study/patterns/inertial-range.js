// ===== Patternflow pattern =====
// Title:   Inertial Range
// Family:  inertialrange
// Idea:    A length of light is cut in two, never in the middle, and the
//          light is not shared out as the length is. Each part is cut again,
//          and again, down to a single LED. They all hang on one upright seam
//          and each reaches out from it as far as it is long, so the smallest
//          are sparks along the seam and the largest are plates that run off
//          the panel. The panel sinks into the seam and never gets there: a
//          spark grows into a plate and leaves, and there are always more.
//          (How the stirring in a rough flow is handed down from large eddies
//          to small ones, unevenly each time. The sizes in between, where it
//          looks the same however close you go, are called the inertial range.
//          From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 802, sheet 804
// Round:   804
// ===============================
// @matrix 64x128
// @knobs Grain=-1..1, Reach=0..4, Meander=0..1, Sliver=0.06..1
// Buttons: K3 tap lets light into all but the smallest plates at once, and it is handed down from size to size until it runs out in the seam
//
// Knob 1: Grain. Which sizes hold the light. Down here the largest do and the seam is black, up there the smallest do and only the seam burns
// Knob 2: Reach. How far a piece reaches for its length. Down here they are tall boxes one inside the other, up there long bars that run to both sides
// Knob 3: Meander. How far the seam winds. Down here it is one straight line with everything reaching out from it, up there it swings from side to side, each piece draws in to its own stretch of it and the largest go dark
// Knob 4: Sliver. How much of its own height a piece fills. Down here all of it, up there a line one LED thin
//
const W = 64, H = 128;
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const MOST = 400, CHAIN = 30, UP = 10; // how many pieces there is room for, how many cuts of the way in are known, and which of them takes up the panel
const FULL = 260 * 256, LEAST = 232, LARGE = 1048576; // how long that one is at least, 256 to an LED, how long a piece has to be to be seen, and from what length on it is all the same what it was cut from
const EYE = 58 * 256, MID = 22 * 256; // the height the panel sinks in at, and where the seam stands when both sides are as bright
const PACE = 22; // how fast it sinks, 65536 to twice as close in a millisecond where the cuts are even
const SHARE = 218, HOLD = 205; // how much of the light one part can take from the other, and how much of what it had from before it keeps, 256 to all
const EVEN = 118, GAIN = 52, COOL = 24, LEAN = 56; // how bright a piece is that got no more than its length, what twice the light adds, what twice the length takes away, and what K1 does to that, 256 to all it has
const FAR = [120, 262], SMALL = 640; // how far a piece reaches for its length with K2 down, 256 to as far as it is long, how much K2 adds, 256 to sixteen times, and below what length it reaches less than that
const JAG = 2800, SIDE = 5 * 256, NEAR = 240; // how far the seam is pushed over where a piece is cut with K3 up, 256 to 3 LEDs and a half at most, how close to the side of the panel it can come, and how much a piece keeps to its own stretch of it then, 256 to all
const FED = 92, FEED = 240, SLOW = 900; // how much light the panel gives, how hard it is fed when it gives less, and how slowly
const PUSH = 18, LAG = 300; // how far the brighter side shoves the seam over, and how heavy the seam is
const FALL = 1500, HOT = 76, SWELL = 40; // how long the light of a tap takes to get to the seam, how much brighter it makes a piece on its way, and how much further that piece reaches
const INK = [[0, 0, 0, 0], [40, 14, 0, 36], [96, 74, 0, 78], [150, 206, 22, 82], [204, 255, 136, 78], [256, 255, 246, 220]];

const bits = (id, at) => (id >>> at) & 255; // eight of the bits a piece was dealt. All there is to know about it is in them
function born(id, r) { // the piece above the cut, or the one below it
  let h = imul(id ^ (r ? 2654435769 : 2135587861), 2246822507);
  h ^= h >>> 15, h = imul(h, 3266489909);
  return (h ^ (h >>> 13)) >>> 0;
}
function cut(id) { // where it is cut, 512 to its length
  const q = 104 + ((bits(id, 0) * 305) >> 8);
  return mag(q - 256) >= 34 ? q : q < 256 ? 222 : 290;
}
const times = (z, q) => (z >> 9) * q + (((z & 511) * q) >> 9); // so much of a length

function follow(s, i) { // the next cut of the way in. It never keeps to one side three times running, so the panel never sinks in at the end of a piece
  const w = ((s.id[i] = born(s.id[i - 1], s.way[i - 1])) >>> 7) & 1;
  s.way[i] = i > 1 && s.way[i - 1] === w && s.way[i - 2] === w ? 1 - w : w;
}
const part = (s, i) => (s.way[i] ? 512 - cut(s.id[i]) : cut(s.id[i])); // how much of a piece the next one of the way in is

function doubled(s, v) { // how many times 1 is doubled to get there, 256 to once
  let o = 2560;
  while (v >= 2048) v >>= 1, o += 256;
  while (v < 1024) v <<= 1, o -= 256;
  return o + s.log[v - 1024];
}

export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = {
    k: ints(4), on: 0, part: 0, frac: 0, rest: 9999, keep: 0, cool: 0, gain: 0, far: 0, small: 0, jag: 0, near: 0, fill: 256, gone: 0, front: 0, wake: 0, tap: 0,
    id: new Uint32Array(CHAIN), way: ints(CHAIN), size: FULL, old: 256, seam: MID, fed: 0, lit: ints(2), tone: new Uint32Array(257), log: ints(1025), row: ints(3 * W), was: ints(3 * W), up: ints(3 * W),
    n: 0, top: ints(MOST), end: ints(MOST), from: ints(MOST), to: ints(MOST), at: ints(MOST), left: ints(MOST), right: ints(MOST), all: ints(MOST), a: ints(MOST), b: ints(MOST), next: ints(MOST),
  };
  for (let i = 0, a = 0; i <= 256; i++) {
    while (i > INK[a + 1][0]) a++;
    const c = INK[a], e = INK[a + 1];
    for (let z = 1; z < 4; z++) s.tone[i] |= (c[z] + div((e[z] - c[z]) * (i - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 1024; i++) { // the part of a doubling from 1024 to 2048
    let v = (1024 + i) << 5, o = 0;
    for (let b = 128; b; b >>= 1) { v = (v * v) >>> 15; if (v >= 65536) v >>= 1, o += b; }
    s.log[i] = i === 1024 ? 256 : o;
  }
  s.id[0] = Math.floor(Math.random() * 4294967296), s.way[1] = 1;
  for (let i = 1; i < CHAIN; i++) follow(s, i);
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], k = s.k;
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - k[i];
    k[i] = !s.on || mag(d) < 128 ? to : k[i] + div(d * ms, ms + 40);
  }
  s.on = 1;
  const up = ((k[1] >> 8) * FAR[1]) >> 8, w = up & 255;
  s.keep = k[0] >> 8, s.cool = COOL + ((s.keep * LEAN) >> 8), s.gain = GAIN + max(0, COOL - mag(s.cool)); // where neither the large nor the small hold more, chance has to tell them apart
  const c = 256 - (k[2] >> 8), e = clip(div(65536 - k[3], 240), 0, 256); // both turn quicker at first
  s.jag = ((65536 - c * c) * JAG) >> 16, s.near = ((256 - c) * NEAR) >> 8, s.fill = (e * e) >> 8;
  s.far = ((FAR[0] * (256 + w + ((w * (w - 256)) >> 10))) >> 8) << (up >> 8);
  s.small = SMALL + ((s.far * s.far) >> 12) + ((max(0, s.keep) * s.far) >> 8) + (((256 - e) * (384 - e)) >> 8) * ((s.far >> 6) + (s.far >> 8)), s.gone = max((s.near * 17) >> 4, 256 - ((s.fill * e) >> 8)); // the further they reach and the thinner they are, the fewer reach that far
  s.rest = min(9999, s.rest + ms);
  if (s.rest > 1000 && input && input.btnPressed && input.btnPressed[2]) s.rest = 0; // tapped any faster it would flicker
  s.tap = s.rest < FALL ? min(256, 16 + ((3 * s.rest) >> 1), (FALL - s.rest) >> 1) : 0, s.front = 2900 - min(s.rest, FALL), s.wake = 48 + (min(s.rest, FALL) >> 3); // all but the smallest light up at once, and the largest go dark again first
  // it goes by so many cuts a second and not by so much closer, so where the way in is a short part the panel sinks faster
  const one = 2560 - doubled(s, 2 * part(s, UP)), two = 2560 - doubled(s, 2 * part(s, UP + 1)), gone = clip(doubled(s, s.size >> 6) - doubled(s, FULL >> 6), 0, one);
  s.frac += (((one + div((two - one) * gone, one) + 256) * PACE) >> 9) * ms;
  s.size += ((s.size >> 8) * (((s.frac >> 2) * 177) >> 8)) >> 6, s.frac &= 3; // twice as close is the natural logarithm of 2, and that is 177 in 256
  while ((s.size >> 9) * part(s, UP) >= FULL) {
    s.size = times(s.size, part(s, UP));
    for (let i = 1; i < CHAIN; i++) s.id[i - 1] = s.id[i], s.way[i - 1] = s.way[i];
    follow(s, CHAIN - 1);
  }
  s.old = 256 - clip(div((doubled(s, s.size >> 6) - doubled(s, FULL >> 6)) * 256, 2560 - doubled(s, 2 * part(s, UP))), 0, 256);
  if (!s.tap) s.fed += div((clip(2 * FED - s.lit[0] - s.lit[1], -200, 200) * FEED - s.fed) * ms, ms + SLOW); // as much light goes in as leaves
  s.seam += div((MID + clip(s.lit[0] - s.lit[1], -400, 400) * PUSH - s.seam) * ms, ms + LAG);
}

function share(s, id, q, r, d, side) { // what light a part has for its length, 256 to a doubling, when what it was cut from had d. Each side of the seam is dealt its own
  const u = bits(id, side ? 8 : 16) - 128, e = u < 0 ? -(115 + ((-u * 141) >> 7)) : 115 + ((u * 141) >> 7), one = (mag(s.keep) * 184) >> 8; // for chance, and for K1
  const t = (((e * (256 - one) + (q < 256 === s.keep < 0 ? one : -one) * 256) >> 8) * SHARE) >> 8, over = (t * (t > 0 ? 512 - q : q)) >> 8;
  return ((d * HOLD) >> 8) + doubled(s, max(60, r ? 1024 - div(over * 1024, 512 - q) : 1024 + div(over * 1024, q))) - 2560;
}

function lay(s, id, y, z, x0, x1, dl, dr) { // a piece z long from y down, and what it is cut into
  if (y + z <= 0 || y >= H * 256 || z < LEAST || s.n >= MOST) return;
  const i = s.n++, o = doubled(s, z), u = o - s.front, hot = (s.tap * (u < 0 ? max(0, 256 + u) : max(0, 256 - ((u * s.wake) >> 8)))) >> 8, l = min(z, LARGE) >> 6;
  const at = (x0 + x1) >> 1;
  const m = y + (z >> 1), half = max(128, ((z >> 1) * s.fill) >> 8);
  const h = min(65536, (((min(z, 262144) >> 4) * s.far) >> 8) * 16), less = ((z < 65536 ? div(z * 256, z + s.small) : 256) * (256 + ((hot * SWELL) >> 8))) >> 8, reach = (h * less) >> 8, own = (mag(x1 - x0) >> 1) + 512;
  const b = EVEN + (s.fed >> 8) - (((o - 3072) * s.cool) >> 8) + ((hot * HOT) >> 8);
  s.top[i] = y, s.end[i] = y + z, s.from[i] = m - half, s.to[i] = max(m + half, m + (((z - (z >> 1)) * s.fill) >> 8)), s.all[i] = min(256, ((z - LEAST) * 328) >> 8); // the smallest are not all there yet
  s.at[i] = at, s.left[i] = at - ((((reach * (150 + bits(id, 4))) >> 8) * (256 - s.near) + own * s.near) >> 8), s.right[i] = at + ((((reach * (150 + bits(id, 12))) >> 8) * (256 - s.near) + own * s.near) >> 8);
  const dim = z < 8192 ? 256 : (max(0, 256 - (max(0, z - 262144) >> 10)) * (256 - ((s.gone * min(256, (z - 8192) >> 6)) >> 8))) >> 8; // the very largest have gone dark, and with K3 or K4 up the large ones go too
  s.a[i] = (clip(b + ((dl * s.gain) >> 8), 0, 256) * dim) >> 8, s.b[i] = (clip(b + ((dr * s.gain) >> 8), 0, 256) * dim) >> 8;
  const q = cut(id), p = times(z, q), f = bits(id, 20) - 128;
  const g = x0 + (((x1 - x0) * q) >> 9) + ((((div((f < 0 ? f - 96 : f + 96) * l, 32 + (l >> 2)) * s.jag) >> 8) * (16384 - l)) >> 14); // the seam is bent where the piece is cut
  const x = g < SIDE ? 2 * SIDE - g : g > W * 256 - SIDE ? 2 * (W * 256 - SIDE) - g : g; // and what would go off the panel is folded back
  lay(s, born(id, 0), y, p, x0, x, share(s, id, q, 0, dl, 0), share(s, id, q, 0, dr, 1));
  lay(s, born(id, 1), y + p, z - p, x, x1, share(s, id, q, 1, dl, 0), share(s, id, q, 1, dr, 1));
  s.next[i] = s.n; // the first one that is not part of it
}

export function draw(display, params) {
  const s = params.st, row = s.row, seam = clip(s.seam >> 8, 1, W - 1);
  let top = UP, z = s.size, y = EYE, dl = 0, dr = 0, ll = 0, lr = 0;
  while (z < LARGE && top) top--, z = div(z * 512, part(s, top)); // back out to the piece everything on the panel was cut from
  for (let i = 0; i < top; i++) { // what light has come down to that one. The oldest cut is forgotten little by little
    const q = cut(s.id[i]), all = i ? 256 : s.old;
    dl = (share(s, s.id[i], q, s.way[i], dl, 0) * all) >> 8, dr = (share(s, s.id[i], q, s.way[i], dr, 1) * all) >> 8;
  }
  for (let i = top, l = z; i < CHAIN; i++) { const p = times(l, cut(s.id[i])); if (s.way[i]) y -= p, l -= p; else l = p; }
  s.n = 0, lay(s, s.id[top], y, z, s.seam, s.seam, dl, dr);
  for (let j = 0; j < H; j++) {
    const a = 256 * j, b = a + 256;
    row.fill(0);
    let g = 0, over = 0, from = 0, to = 0, till = 0; // a piece that has only part of this row, and all that was cut from it, go on together. What it leaves of the row can belong to the piece below it, and that one is painted by itself and the two are mixed, or what is behind them would show between
    const close = () => { if (over) settle(row, s.up, row, over); else if (g) settle(s.was, row, row, g); g = over = 0; };
    for (let i = 0; i < s.n;) { // every piece in this row, the larger ones first
      const c = ((min(b, s.to[i]) - max(a, s.from[i])) * s.all[i]) >> 8;
      if (c > 0) {
        if (g && (i >= till || c >= 256 || s.from[i] < from - 16 || s.to[i] > to + 16)) { // with K4 up a small one can stand out from what it was cut from
          if (!over && i >= till && s.from[i] === to && s.all[i] === 256 && c + g === 256) s.up.set(row), row.set(s.was), over = g, g = c, from = to, to = s.to[i], till = s.next[i];
          else close();
        }
        if (!g && c < 256 && s.all[i] === 256) g = c, from = s.from[i], to = s.to[i], till = s.next[i], s.was.set(row);
        const e = !g ? c : c >= g ? 256 : div(c * 256, g);
        span(row, max(0, s.left[i], s.at[i] & -256), min(W * 256, s.right[i]), s.tone[s.b[i]], e), span(row, max(0, s.left[i]), min(W * 256, s.at[i]), s.tone[s.a[i]], e); // the LED the seam is in is filled from both sides
      }
      for (i++; i < s.n && (s.top[i] >= b || s.end[i] <= a);) i = s.next[i];
    }
    close();
    for (let x = 0; x < W; x++) {
      if (x < seam) ll += row[3 * x]; else lr += row[3 * x];
      display.setPixel(x, j, row[3 * x], row[3 * x + 1], row[3 * x + 2]);
    }
  }
  s.lit[0] = div(ll, seam * H), s.lit[1] = div(lr, (W - seam) * H);
}

function mix(o, t, z, r, g, b, e) { // so much of a light over what is there. Half of it looks like three quarters, so a line between two LEDs is as bright as one on them
  const c = (r + g > o[z] + o[z + 1] ? e * (512 - e) : e * e) >> 8;
  t[z] = o[z] + (((r - o[z]) * c) >> 8), t[z + 1] = o[z + 1] + (((g - o[z + 1]) * c) >> 8), t[z + 2] = o[z + 2] + (((b - o[z + 2]) * c) >> 8);
}
function settle(o, t, to, e) { // so much of one row over another
  for (let z = 0; z < 3 * W; z += 3) mix(o, to, z, t[z], t[z + 1], t[z + 2], e);
}
function span(row, x0, x1, t, c) { // light from x0 to x1 over what is there, 256 to an LED
  for (let x = x0 >> 8; x * 256 < x1; x++) mix(row, row, 3 * x, t & 255, (t >> 8) & 255, (t >> 16) & 255, ((min(x1, x * 256 + 256) - max(x0, x * 256)) * c) >> 8);
}
