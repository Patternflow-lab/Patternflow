// ===== Patternflow pattern =====
// Title:   Inertial Range
// Family:  inertialrange
// Idea:    WIP
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 802, sheet 804
// Round:   804
// ===============================
// @matrix 64x128
// @knobs Grain=-1..1, Reach=0..4, Jag=0..1, Sliver=0.06..1
// Buttons: K3 tap sinks the panel into the seam all at once
//
// Knob 1: Keep.
// Knob 2: Reach.
// Knob 3: Stray.
// Knob 4: Thin.
//
const W = 64, H = 128;
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const NODES = 640, CHAIN = 20, UP = 10; // how many pieces are kept at most, how many cuts along the way in, and which of them fills the panel
const FULL = 260 * 256; // how long that one is at the least, 256 to an LED
const EYE = 58 * 256, MID = 30 * 256; // the height all of it grows out of, and where the seam stands with as much light on one side as on the other
const PACE = 26; // how fast the panel sinks in, 65536 to a doubling in a thousandth of a second for a cut in halves
const SHARE = 218, HOLD = 205; // how much of its light a piece can lose to the other in a cut, and how much of what its forebears had it still has, 256 to all
const EVEN = 118, GAIN = 52, COOL = 24, LEAN = 56; // how bright a piece is that has only its share, what a doubling of that adds, and what it loses each time it has grown to twice the length, 256 to all of it
const FAR = [150, 236], SMALL = 640; // how far a piece reaches for its length with K2 down, 256 to as far as it is long, how many doublings K2 adds, 256 to two, and below what length it reaches less
const STRAY = 420, SOFT = 8; // how far a piece stands off the seam with K3 up, 256 to its length, and how soon that stops growing with it
const FED = 92, FEED = 30, SLOW = 900; // how much light the panel is meant to give, how hard it is fed when it gives less, and how slowly
const PUSH = 26, LAG = 300; // how far the seam gives way to the brighter side, and how heavy it is
const FALL = 1300, HOT = 90, SWELL = 120; // how long the light of a tap is on its way down to the smallest, how much brighter the pieces it is in are, and how much further they reach
const INK = [[0, 0, 0, 0], [40, 14, 0, 36], [96, 74, 0, 78], [150, 206, 22, 82], [204, 255, 136, 78], [256, 255, 246, 220]];

const mix = (id, r) => { let h = imul(id ^ (r ? 2654435769 : 2135587861), 2246822507); h ^= h >>> 15, h = imul(h, 3266489909); return (h ^ (h >>> 13)) >>> 0; };
const bits = (id, at) => (id >>> at) & 255;

function cut(id) { // where a piece is cut, 512 to its length. Never in the middle
  const q = 104 + ((bits(id, 0) * 305) >> 8);
  return mag(q - 256) < 34 ? (q < 256 ? 222 : 290) : q;
}

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, part: 0, id: new Uint32Array(CHAIN), way: new Int32Array(CHAIN), size: FULL, frac: 0, seam: MID, rest: 9999, light: new Int32Array(2), n: 0, tone: new Uint32Array(257), log: new Int32Array(1025),
    y: new Int32Array(NODES), z: new Int32Array(NODES), x: new Int32Array(NODES), l: new Int32Array(NODES), r: new Int32Array(NODES), a: new Int32Array(NODES), c: new Uint32Array(NODES), d: new Uint32Array(NODES), next: new Int32Array(NODES), top: new Int32Array(NODES), end: new Int32Array(NODES), row: new Int32Array(3 * W),
    fed: 0, old: 256, small: 0, cool: 0, front: 0, tap: 0, keep: 0, far: 0, stray: 0, thin: 0,
  };
  for (let i = 0, a = 0; i <= 256; i++) {
    while (i > INK[a + 1][0]) a++;
    const c = INK[a], e = INK[a + 1];
    for (let z = 1; z < 4; z++) s.tone[i] |= (c[z] + div((e[z] - c[z]) * (i - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 1024; i++) { // how many doublings from 1024 to 2048, 256 to one
    let v = (1024 + i) << 5, o = 0;
    for (let b = 128; b; b >>= 1) { v = (v * v) >>> 15; if (v >= 65536) v >>= 1, o += b; }
    s.log[i] = i === 1024 ? 256 : o;
  }
  s.id[0] = Math.floor(Math.random() * 4294967296);
  s.way[0] = 0, s.way[1] = 1;
  for (let i = 1; i < CHAIN; i++) follow(s, i);
}

function follow(s, i) { // the next cut along the way in. It never keeps to one side three times running, so it stays clear of the ends
  s.id[i] = mix(s.id[i - 1], s.way[i - 1]);
  const w = (s.id[i] >>> 7) & 1;
  s.way[i] = i > 1 && s.way[i - 1] === w && s.way[i - 2] === w ? 1 - w : w;
}

const part = (s, i) => (s.way[i] ? 512 - cut(s.id[i]) : cut(s.id[i])); // how much of a piece the next one along the way in is

function doublings(s, v) { // of 1, 256 to one
  let o = 0;
  while (v >= 2048) v >>= 1, o += 256;
  while (v < 1024) v <<= 1, o -= 256;
  return o + 2560 + s.log[v - 1024];
}

function warmth(s, id, q, r, d, side) { // what light a piece has for its length after the cut, 256 to a doubling
  const u = bits(id, side ? 8 : 16) - 128, e = u < 0 ? -(115 + ((-u * 141) >> 7)) : 115 + ((u * 141) >> 7), small = q < 256 ? 256 : -256;
  const to = (e * (256 - ((mag(s.keep) * 184) >> 8)) + (s.keep < 0 ? small : -small) * ((mag(s.keep) * 184) >> 8)) >> 8;
  const t = (to * SHARE) >> 8, over = t > 0 ? (t * (512 - q)) >> 8 : (t * q) >> 8; // 512 to all the light there is
  const has = max(60, r ? 1024 - div(over * 1024, 512 - q) : 1024 + div(over * 1024, q));
  return ((d * HOLD) >> 8) + doublings(s, has) - 2560;
}

function aside(s, id, z) { // how far a piece stands off the one it was cut from
  const l = min(z, 131072) >> 6;
  return div((((bits(id, 20) - 128) * l) >> 3) * s.stray, 64 + ((l * l) >> SOFT));
}

function lay(s, id, y, z, x, dl, dr) { // a piece z long from y down, and what it is cut into
  if (y + z <= 0 || y >= H * 256 || z < 180 || s.n >= NODES) return;
  const i = s.n++, o = doublings(s, z), u = o - s.front, hot = s.tap ? (s.tap * (u < 0 ? max(0, 256 + u) : max(0, 256 - (u >> 1)))) >> 8 : 0;
  const b = EVEN + (s.fed >> 8) - (((o - 3072) * s.cool) >> 8) + ((hot * HOT) >> 8);
  const at = x + aside(s, id, z), half = max(128, (((z >> 1) - 128) * (256 - s.thin)) >> 8), m = y + (z >> 1);
  const h = min(65536, (((min(z, 262144) >> 4) * s.far) >> 8) * 16), less = ((z < 65536 ? div(z * 256, z + s.small) : 256) * (256 + ((hot * SWELL) >> 8))) >> 8;
  s.top[i] = y, s.end[i] = y + z;
  s.y[i] = m - half, s.z[i] = m + half, s.x[i] = at, s.a[i] = clip(div((z - 180) * 256, 200), 0, 256);
  s.l[i] = at - (((h * less) >> 8) * (150 + bits(id, 4)) >> 8), s.r[i] = at + (((h * less) >> 8) * (150 + bits(id, 12)) >> 8);
  s.c[i] = s.tone[clip(b + ((dl * GAIN) >> 8), 0, 256)], s.d[i] = s.tone[clip(b + ((dr * GAIN) >> 8), 0, 256)];
  const q = cut(id), p = (z >> 9) * q + (((z & 511) * q) >> 9);
  lay(s, mix(id, 0), y, p, at, warmth(s, id, q, 0, dl, 0), warmth(s, id, q, 0, dr, 1));
  lay(s, mix(id, 1), y + p, z - p, at, warmth(s, id, q, 1, dl, 0), warmth(s, id, q, 1, dr, 1));
  s.next[i] = s.n;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.rest = min(9999, s.rest + ms);
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * ms, ms + 40);
  }
  s.on = 1;
  s.keep = s.k[0] >> 8, s.cool = COOL + ((s.keep * LEAN) >> 8), s.stray = ((s.k[2] >> 8) * STRAY) >> 8, s.thin = clip(div((s.k[3] >> 4) - 246, 15), 0, 256);
  const up = (s.k[1] >> 8) * FAR[1] >> 8, w = up & 255; // K2, 256 to a doubling
  // a piece twice as small takes a third off the time the light is in it, so it falls faster and faster
  const left = FALL - s.rest;
  s.tap = left > 0 ? min(256, s.rest * 2 + 120) : 0, s.front = left > 0 ? 3420 + (((doublings(s, left) - doublings(s, FALL)) * 3) >> 1) : 0;
  s.far = (FAR[0] * (256 + w + ((w * (w - 256)) >> 10)) >> 8) << (up >> 8), s.small = SMALL + ((s.far * s.far) >> 11) + s.thin * ((s.far >> 6) + (s.far >> 8));
  if (input && input.btnPressed && input.btnPressed[2]) s.rest = 0;
  // it sinks in by so many cuts a second, so an uneven cut goes by faster than an even one
  const one = 2560 - doublings(s, part(s, UP) * 2), two = 2560 - doublings(s, part(s, UP + 1) * 2);
  const gone = clip(doublings(s, s.size >> 6) - doublings(s, FULL >> 6), 0, one), rate = one + div((two - one) * gone, one);
  s.frac += (((rate + 256) * PACE) >> 9) * ms; // 65536 to a doubling
  const grow = s.frac >> 2; s.frac &= 3;
  s.size += ((s.size >> 8) * ((grow * 177) >> 8)) >> 6; // 16384 to a doubling, and a doubling is ln 2
  while (((s.size >> 9) * part(s, UP)) >= FULL) {
    s.size = (s.size >> 9) * part(s, UP) + (((s.size & 511) * part(s, UP)) >> 9);
    for (let i = 1; i < CHAIN; i++) s.id[i - 1] = s.id[i], s.way[i - 1] = s.way[i];
    follow(s, CHAIN - 1);
  }
  s.old = 256 - clip(div((doublings(s, s.size >> 6) - doublings(s, FULL >> 6)) * 256, 2560 - doublings(s, part(s, UP) * 2)), 0, 256);
  const fed = clip(2 * FED - s.light[0] - s.light[1], -200, 200) * FEED * 8; // as much light goes in as leaves
  if (!s.tap) s.fed += div((fed - s.fed) * ms, ms + SLOW);
  const push = clip(s.light[0] - s.light[1], -400, 400) * PUSH; // the brighter side shoves the seam over
  s.seam += div((MID + push - s.seam) * ms, ms + LAG);
}

export function draw(display, params) {
  const s = params.st;
  let z = s.size, top = UP, dl = 0, dr = 0, y = 0;
  while (top > 6 && z < 1048576) top--, z = div(z * 512, part(s, top)); // the longest it need start from
  for (let i = 0; i < top; i++) { // what light has come down to it, the oldest cut forgotten little by little
    const q = cut(s.id[i]), w = s.way[i], a = warmth(s, s.id[i], q, w, dl, 0);
    dr = warmth(s, s.id[i], q, w, dr, 1), dl = a;
    if (!i) dl = (dl * s.old) >> 8, dr = (dr * s.old) >> 8;
  }
  for (let i = top, l = z; i < CHAIN; i++) { const p = (l >> 9) * cut(s.id[i]) + (((l & 511) * cut(s.id[i])) >> 9); if (s.way[i]) y += p, l -= p; else l = p; }
  s.n = 0;
  lay(s, s.id[top], EYE - y, z, s.seam, dl, dr);
  const row = s.row;
  let ll = 0, lr = 0, nl = 0, nr = 0;
  for (let j = 0; j < H; j++) {
    row.fill(0);
    const a = j * 256, b = a + 256;
    for (let i = 0; i < s.n;) {
      const t = max(a, s.y[i]), u = min(b, s.z[i]);
      if (u > t) { const c = ((u - t) * s.a[i]) >> 8; span(row, s.l[i], s.x[i], s.c[i], c), span(row, s.x[i], s.r[i], s.d[i], c); }
      for (i++; i < s.n && (s.top[i] >= b || s.end[i] <= a); i = s.next[i]);
    }
    const at = clip(s.seam >> 8, 1, W - 1);
    for (let x = 0; x < W; x++) {
      const r = row[3 * x], g = row[3 * x + 1], e = row[3 * x + 2], v = r;
      if (x < at) ll += v, nl++; else lr += v, nr++;
      display.setPixel(x, j, r, g, e);
    }
  }
  s.light[0] = div(ll, nl), s.light[1] = div(lr, nr);
}

function span(row, x0, x1, t, c) { // light from x0 to x1, 256 to an LED, over what is there
  x0 = max(0, x0), x1 = min(W * 256, x1);
  const r = t & 255, g = (t >> 8) & 255, b = (t >> 16) & 255;
  for (let x = x0 >> 8; x * 256 < x1; x++) {
    const w = min(x1, x * 256 + 256) - max(x0, x * 256), e = (w * c) >> 8, i = 3 * x;
    row[i] += ((r - row[i]) * e) >> 8, row[i + 1] += ((g - row[i + 1]) * e) >> 8, row[i + 2] += ((b - row[i + 2]) * e) >> 8;
  }
}
