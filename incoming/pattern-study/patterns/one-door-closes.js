// ===== Patternflow pattern =====
// Title:   One Door Closes
// Family:  enfilade
// Idea:    You walk through a row of rooms, each painted one flat colour, and the doors swing open ahead of you. The colour of the next room falls in over the floor before you get there. Every few rooms the door ahead slams in your face, and a door opens where there was only wall.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The saying that when one door closes another opens, the coloured walls of Luis Barragan's houses, and the portals of early 1990s games, where a room is only drawn through the doorway you see it by. Pattern round 739
// Round:   739
// ===============================
// @matrix 64x128
// @knobs Open=-1..1, Rooms=0..4, Bend=-1..1, Paint=0..1
// Buttons: K1 tap slams the door ahead, and another one opens: a door in the wall beside it, or a small one in the door itself. Another tap slams that, and the first opens again.
// Knob 1: Open. How far open the doors ahead stand, all of them at once. All the way down each one stays shut until you are nearly at it, in the middle it swings open as you come up to it, and all the way up every door is open and you see right down the row. A room is as light as its door is open.
// Knob 2: Rooms. How long a room is, from a long hall to a room hardly deeper than its door is wide. The walk keeps the same beat, one room to 1.4 seconds.
// Knob 3: Bend. The row runs straight in the middle and curves away to the left or to the right at the ends.
// Knob 4: Paint. Six colours of room, one room changing after another: pink, yellow, blue and orange first, then teal with coral and sand, then violet with lime, and reds with white at the far end.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, SUB = 4, SEE = 8, RING = 16, PACE = 780; // a tick is in microseconds, 60 a second; slices to an LED, rooms ahead that are drawn, and how far a tick goes, 65536ths of a room
const HALF = 512, TALL = 1024, THICK = 70, LENS = 819, NEAR = 24; // half as wide as a room is, how far the floor and the ceiling are from the eye, the thickness of a wall, 16 times 51.2 LEDs, and the nearest thing drawn
const EACH = 6, TONES = 5, PAINT = [ // the ceiling, the wall ahead, the wall on the left, the one on the right and the floor, six rooms to a set
  0xff9cc8, 0xff3c98, 0xbc1480, 0xff68b0, 0x840c64, 0xfff2a8, 0xffcc28, 0xf08a10, 0xffe060, 0xd84c0c, 0x60b4ff, 0x2060f4, 0x1030ac, 0x3c84ff, 0x101870,
  0xffb888, 0xff6820, 0xd43010, 0xff8c44, 0x981a1c, 0xa4f4e4, 0x1cc0bc, 0x087c98, 0x50dcd0, 0x084870, 0xd4a8ff, 0x8838ec, 0x5018b0, 0xa464ff, 0x300c80,
  0x7fe8e0, 0x14a0a8, 0x086078, 0x30c4c4, 0x063e5c, 0xffc4b0, 0xff6e58, 0xd43c48, 0xff8c70, 0x8c1c48, 0xfffce8, 0xffe8b8, 0xf8b878, 0xfff4d0, 0xe08858,
  0x90c0ff, 0x2c68e8, 0x1438a0, 0x4c8cff, 0x101c68, 0xd8ffe0, 0x78e8b0, 0x28b090, 0xa0f8c8, 0x107078, 0xffe4e8, 0xffa8b8, 0xe87098, 0xffc0cc, 0xb04080,
  0xb8a0ff, 0x5c34e0, 0x34189c, 0x7c54ff, 0x1c0c64, 0xffa0e8, 0xe828b0, 0x980c88, 0xff50c8, 0x5c0868, 0xf8ffb0, 0xb8f038, 0x58b828, 0xd4ff60, 0x207840,
  0xa0ffc8, 0x10b870, 0x087060, 0x3cdc90, 0x064850, 0xc0f0ff, 0x40b8ff, 0x1878d8, 0x70d0ff, 0x10489c, 0xfff0d0, 0xffb070, 0xf07850, 0xffc890, 0xb84060,
  0xffb0a0, 0xf42c28, 0xa81030, 0xff5848, 0x68083c, 0xe890b8, 0x9c1c5c, 0x5c0c4c, 0xc03c74, 0x380840, 0xffecc8, 0xffa850, 0xf07030, 0xffc070, 0xc04030,
  0xffd8dc, 0xff7890, 0xd84070, 0xff98a8, 0x982060, 0xffffff, 0xfff4ec, 0xffccc0, 0xfffaf4, 0xf09c90, 0xd0f4ff, 0x60c8f8, 0x2888d0, 0x8cdcff, 0x1858a0,
];
const DEEP = [1, 2, 4, 1, 4], SHARE = [160, 160, 100, 160, 0]; // in a room whose door is shut each colour sinks toward a deeper one of that room, and how far, 256ths. A handle keeps its own
const KINDS = [0, 1, 2, 0, 1, 3, 1, 4]; // hung on the left, on the right, a pair, one that slides aside and one that goes up
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const div = (a, b) => Math.trunc(a / b);
const blend = (a, b, t) => { let v = 0; for (let q = 16; q >= 0; q -= 8) v = (v << 8) | mix((a >> q) & 255, (b >> q) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const doors = () => ({ wide: ints(RING), off: ints(RING), top: ints(RING), kind: ints(RING), leaf: ints(RING) });
const newState = () => {
  const s = { acc: 0, first: 1, k: ints(4), want: ints(4), seed: 0, cur: 1, beat: 7000, at: 0, ex: 0, from: 0, lag: 0, calm: 5, shut: 0, ey: 0, ev: 0, door: doors(), old: doors(), open: ints(RING), vel: ints(RING), hid: ints(RING), trick: ints(RING), paint: ints(RING), sin: ints(513), ink: ints(EACH * TONES), lit: ints((SEE + 1) * 4 * TONES), z: ints(SEE + 1), c: ints(SEE + 1), RB: ints(H), G: ints(H) };
  for (let i = 0; i <= 512; i++) { const v = i * (512 - i); s.sin[i] = Math.floor((v * 65536) / (327680 - v)); } // Bhaskara's sine, Q14, half a turn in 512
  return s;
};

function build(s, n) { // room n, the wall at its end and the doorway in it
  const i = n & (RING - 1), p = (n - 1) & (RING - 1), pp = (n - 2) & (RING - 1), h = hash(s.seed + n * 7), d = s.door;
  s.trick[i] = --s.calm < 0 ? 1 : 0, s.hid[i] = s.open[i] = s.vel[i] = 0;
  if (s.trick[i]) s.calm = 3 + ((h >>> 9) & 1), d.wide[i] = 196 + (h & 15), d.off[i] = h & 128 ? 240 : -240, d.top[i] = -720 + ((h >>> 15) & 255);
  else d.wide[i] = 210 + (h & 127), d.off[i] = ((h & 128 ? 64 + ((h >>> 8) & 63) : -64 - ((h >>> 8) & 63)) * (440 - d.wide[i])) >> 7, d.top[i] = -840 + ((((h >>> 15) & 511) * 7) >> 3);
  d.kind[i] = KINDS[(h >>> 24) & 7];
  let c = (s.paint[p] + 1 + ((h >>> 27) & 3)) % EACH, l = (h >>> 20) % EACH;
  while (c === s.paint[p] || c === s.paint[pp]) c = (c + 1) % EACH; // neither of the last two rooms
  while (l === c || l === s.paint[p]) l = (l + 1) % EACH; // and the door into it is neither this colour nor that of the room before
  s.paint[i] = c, d.leaf[p] = l;
}
const deep = (s) => (s.k[1] < 512 ? 2400 - ((s.k[1] * 1150) >> 9) : 1250 - (((s.k[1] - 512) * 550) >> 9)); // how long a room is
function another(s, i) { // the door that slammed stays shut, and there is one beside it that nobody had noticed, or a small one in the door itself. If that is the one that slammed, the first opens again
  const d = s.door, o = s.old, w = d.wide[i], x = d.off[i], t = d.top[i], leaf = d.leaf[i], kind = d.kind[i], room = HALF - 50 + Math.abs(x) - w, was = s.hid[i];
  if (was) d.wide[i] = o.wide[i], d.off[i] = o.off[i], d.top[i] = o.top[i], d.leaf[i] = o.leaf[i], d.kind[i] = o.kind[i], s.hid[i] = was > 2 ? was - 2 : was + 2;
  else if (room >= 300) d.wide[i] = Math.min(230, room >> 1), d.off[i] = x > 0 ? d.wide[i] - HALF + 30 : HALF - 30 - d.wide[i], d.leaf[i] = s.paint[i], d.top[i] = Math.max(-840, t - 120), d.kind[i] = x > 0 ? 0 : 1, s.hid[i] = 1;
  else d.wide[i] = (w * 5) >> 3, d.top[i] = t + ((TALL - t) >> 2), d.kind[i] = x > 0 ? 1 : 0, s.hid[i] = 2;
  o.wide[i] = w, o.off[i] = x, o.top[i] = t, o.leaf[i] = leaf, o.kind[i] = kind, s.open[i] = s.vel[i] = 0;
}
function slam(s) { // the door ahead goes shut, and one that is shut already gets a knock
  const i = s.cur & (RING - 1);
  s.shut = s.open[i] > 200 ? 1 : 29, s.trick[i] = 0;
}
function step(s) {
  const { k, open, vel } = s, i0 = s.cur & (RING - 1);
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (s.trick[i0] && !s.shut && s.beat > 24000 && open[i0] > 2600) slam(s);
  if (s.shut) { // you are thrown back a little, stand there, and then the other one opens
    s.shut++, s.beat += (13000 - s.beat) >> 3;
    if (s.shut === 30 || (open[i0] === 0 && s.shut < 30)) s.shut = 30, s.ev = 26; // it hits the frame, and you feel it
    if (s.shut === 62) another(s, i0), s.shut = 0;
  } else s.beat += PACE;
  s.ev -= ((s.ey * 90) >> 8) + ((s.ev * 40) >> 8), s.ey += s.ev;
  const when = k[0] < 0 ? -40000 - ((k[0] * 66000) >> 8) : -40000 - k[0] * k[0] * 7, quick = k[0] < 0 ? 75 - ((k[0] * 75) >> 8) : 75; // how far into its room the walk has to be for a door to begin to open, and how quickly it goes from there
  for (let j = 0; j < SEE; j++) {
    const i = (s.cur + j) & (RING - 1), on = s.beat - j * 65536;
    if (j === 0 && s.shut) { open[i] = Math.max(0, open[i] - 200 - s.shut * 45), vel[i] = 0; continue; }
    const to = s.hid[i] ? 4096 : clip(((on - when) * quick) >> 10, 0, 4096); // and it opens as far as you have come
    vel[i] += ((to - open[i]) * 15) >> 10, vel[i] -= (vel[i] * 150) >> 10;
    open[i] = Math.max(0, open[i] + vel[i]);
  }
  if (s.beat >= 65536) s.from = s.door.off[i0], s.beat -= 65536, s.cur++, build(s, s.cur + SEE);
  const drag = k[0] < 0 ? mix(150, 200, -k[0]) : mix(150, 60, k[0]), a = ((s.beat >> 6) + 307) & 1023, turn = (a < 512 ? s.sin[a] : -s.sin[a - 512]) - s.sin[307]; // slow where you come into a room and quick from there on through the door
  const to = s.beat + ((((turn * drag) >> 8) * 163) >> 8), close = 65536 - div(40632320, deep(s)); // nobody walks into a door: you wait in front of it until it is half open
  s.lag += ((open[s.cur & (RING - 1)] < 2000 ? Math.max(0, to - close) : 0) - s.lag) >> 3;
  s.at = clip(to - s.lag, 0, 65535);
  const f = 256 - (s.at >> 8), e = (f * f * (768 - 2 * f)) >> 16;
  s.ex += ((mix(s.door.off[s.cur & (RING - 1)], s.from, e) - s.ex) * 40) >> 8; // the eye heads for the next doorway
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let n = 0; n <= SEE + 1; n++) build(s, n);
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.shut) slam(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { z, c, RB, G, ink, lit, paint, door, old, sin, hid, k } = s;
  const D = deep(s), into = Math.floor((s.at * D) / 65536); // how long a room is and how far into this one you are
  const t3 = (Math.max(0, k[3] - 16) * 16) / 5 | 0, set = Math.min(2, t3 >> 8);
  for (let r = 0; r < EACH; r++) { // one room is painted over after another
    const f = clip((t3 - set * 256) * 7 - r * 256, 0, 256);
    for (let q = 0; q < TONES; q++) ink[r * TONES + q] = blend(PAINT[(set * EACH + r) * TONES + q], PAINT[(set * EACH + EACH + r) * TONES + q], f);
  }
  for (let j = 0; j <= SEE; j++) z[j] = j * D - into, c[j] = (div(z[j] * (z[j] - 400), D) * k[2] * 3) >> 11; // where the walls are, and how far aside the bend has taken them
  for (let j = 0; j <= SEE; j++) { // a room is as light as its door is open
    const n = (s.cur + j) & (RING - 1), b = (n - 1) & (RING - 1);
    for (let m = 0; m < 4; m++) { // the room, the door ahead, the one that was opened into it and the one that has slammed
      const own = [paint[n], door.leaf[n], door.leaf[b], old.leaf[n]][m] * TONES, l = 4096 - Math.min(4096, s.open[m === 2 ? b : n]);
      for (let q = 0; q < TONES; q++) lit[(j * 4 + m) * TONES + q] = blend(ink[own + q], ink[own + DEEP[q]], m && !q ? 0 : (l * SHARE[q]) >> 12);
    }
  }
  const tall = (h, t) => 1024 + div((h - s.ey) * LENS, t); // where a height is seen at a depth, 16ths of an LED from the top
  const span = (a, b, rgb) => { // one slice of a column from a down to b
    if (b <= a) return;
    const rb = rgb & 0xff00ff, g = (rgb >> 8) & 255, last = (b - 1) >> 4;
    let v = a >> 4;
    if (v === last) { RB[v] += rb * (b - a), G[v] += g * (b - a); return; }
    const head = v * 16 + 16 - a, tail = b - last * 16;
    RB[v] += rb * head, G[v] += g * head;
    while (++v < last) RB[v] += rb * 16, G[v] += g * 16;
    RB[v] += rb * tail, G[v] += g * tail;
  };
  const leafed = (a, b, along, len, top, t, own, tone) => { // a door, with its handle
    if (along > len - 84 && along < len - 36) {
      const m = top + ((TALL - top) >> 1), p = clip(tall(m - 40, t), a, b), q = clip(tall(m + 200, t), a, b);
      span(a, p, lit[own + tone]), span(p, q, lit[own]), span(q, b, lit[own + tone]);
    } else span(a, b, lit[own + tone]);
  };
  for (let i = 0; i < W * SUB; i++) {
    if (!(i & (SUB - 1))) RB.fill(0), G.fill(0);
    const u = (2 * i + 1 - W * SUB) * 10; // how far aside this slice of the eye goes to each step ahead, Q12
    let y0 = 0, y1 = H * 16; // what is still open to look through
    for (let j = 0; j < SEE && y0 < y1; j++) {
      const n = (s.cur + j) & (RING - 1), b = (n - 1) & (RING - 1), me = j * 4 * TONES, you = me + 4 * TONES, sun = ink[paint[(n + 1) & (RING - 1)] * TONES], zk = z[j + 1];
      const w = door.wide[n], x0 = c[j + 1] + door.off[n] - s.ex, kind = door.kind[n], op = Math.min(4096, s.open[n]);
      const slope = div((c[j + 1] - c[j]) * 4096, D), q = u - slope, edge = c[j + 1] - ((slope * zk) >> 12) - s.ex; // the walls either side
      let end = zk, side = 0;
      if (q) { const t = div((edge + (q > 0 ? HALF : -HALF)) * 4096, q); if (t < end) end = Math.max(NEAR, t), side = q > 0 ? 3 : 2; }
      const floor = (a, d) => { // the floor from a, further off, down to d, and the light from the next room on it
        if (d <= a) return;
        if (op > 40) {
          const got = (w * 2 * (kind < 3 ? 4096 - (sin[256 + (op >> 4)] >> 2) : op)) >> 12, p = (400 * op) >> 12, r = (1500 * op) >> 12;
          const lo = kind === 0 || kind === 3 ? x0 + w - got : kind === 2 ? x0 - (got >> 1) : x0 - w, hi = kind === 1 ? x0 - w + got : kind === 2 ? x0 + (got >> 1) : x0 + w;
          let ta = Math.max(NEAR, zk - 200 - ((op * 900) >> 12)), tb = zk; // it widens as it comes: lo - p (zk - t) <= u t <= hi + r (zk - t)
          const m1 = u - p, k1 = lo - ((p * zk) >> 12), m2 = u + r, k2 = hi + ((r * zk) >> 12);
          if (m1 > 0) ta = Math.max(ta, div(k1 * 4096, m1)); else if (m1 < 0) tb = Math.min(tb, div(k1 * 4096, m1)); else if (k1 > 0) tb = 0;
          if (m2 > 0) tb = Math.min(tb, div(k2 * 4096, m2)); else if (m2 < 0) ta = Math.max(ta, div(k2 * 4096, m2)); else if (k2 < 0) tb = 0;
          if (tb > ta) {
            const la = clip(tall(TALL, tb), a, d), lb = clip(tall(TALL, ta), a, d);
            span(a, la, lit[me + 4]), span(la, lb, sun), span(lb, d, lit[me + 4]);
            return;
          }
        }
        span(a, d, lit[me + 4]);
      };
      if (door.kind[b] < 3) { // the door that was opened into this room
        const kd = door.kind[b], wb = door.wide[b], len = kd === 2 ? wb : wb * 2, ang = (s.open[b] * 270) >> 12, cosine = ang <= 256 ? sin[256 + ang] : -sin[ang - 256], hz = z[j] + THICK;
        for (let m = kd & 1; m <= (kd ? 1 : 0); m++) { // 0 hangs on the left and 1 on the right
          const hx = c[j] + door.off[b] + (m ? wb : -wb) - s.ex, dx = m ? -cosine : cosine, den = dx - ((u * sin[ang]) >> 12);
          if (!den) continue;
          const along = div((((u * hz) >> 12) - hx) * 16384, den);
          if (along < 0 || along > len) continue;
          const t = hz + ((sin[ang] * along) >> 14);
          if (t < NEAR || t >= end) continue;
          const a = clip(tall(door.top[b], t), y0, y1), d = clip(tall(TALL, t), y0, y1);
          floor(d, y1), leafed(a, d, along, len, door.top[b], t, me + 2 * TONES, cosine > 9000 ? 1 : m ? 3 : 2);
          y1 = a;
        }
      }
      const yc = clip(tall(-TALL, end), y0, y1), yf = clip(tall(TALL, end), y0, y1);
      span(y0, yc, lit[me]), floor(yf, y1), y0 = yc, y1 = yf;
      if (side) { span(y0, y1, lit[me + side]), y0 = y1; break; }
      const far = zk + THICK, x = (u * zk) >> 12, X = (u * far) >> 12, mid = c[j + 1] + old.off[n] - s.ex, dw = old.wide[n];
      const mine = x >= x0 - w && x < x0 + w && !(hid[n] === 1 && !s.open[n]), gone = (hid[n] === 2 || (hid[n] === 1 && !mine)) && x >= mid - dw && x < mid + dw; // whether this slice looks into the doorway, or at a door that has slammed
      if (!mine && !gone) { span(y0, y1, lit[me + 1]), y0 = y1; break; }
      const hole = gone ? mid : x0, hw = gone ? dw : w, head = gone ? old.top[n] : door.top[n], yl = clip(tall(head, zk), y0, y1);
      span(y0, yl, lit[me + 1]), y0 = yl;
      if (!gone && kind === 3 && x - x0 < w - ((op * w * 2) >> 12)) { span(y0, y1, lit[me + TONES + 1]), y0 = y1; break; }
      if (!gone && kind === 4) { const y = clip(tall(TALL - (((TALL - head) * op) >> 12), zk), y0, y1); span(y0, y, lit[me + TONES + 1]), y0 = y; }
      if (X < hole - hw || X >= hole + hw) { // the frame is as thick as the wall and has the colours of the next room
        const r = X >= hole + hw, t = Math.max(NEAR, div((hole + (r ? hw : -hw)) * 4096, u)), a = clip(tall(head, t), y0, y1), d = clip(tall(TALL, t), y0, y1);
        span(y0, a, lit[you + 2]), span(a, d, lit[you + (r ? 3 : 2)]), span(d, y1, lit[you]), y0 = y1;
        break;
      }
      const a = clip(tall(head, far), y0, y1), d = clip(tall(TALL, far), y0, y1);
      span(y0, a, lit[you + 2]), span(d, y1, lit[you]), y0 = a, y1 = d;
      if (gone) {
        const own = me + 3 * TONES;
        if (hid[n] === 2 && s.open[n] && X >= x0 - w && X < x0 + w) { const y = clip(tall(door.top[n], far), y0, y1); span(y0, y, lit[own + 1]), y0 = y; } // the small door in the big one
        else { leafed(y0, y1, old.kind[n] === 1 ? mid + dw - X : old.kind[n] ? 0 : X - mid + dw, dw * 2, head, far, own, 1), y0 = y1; }
      }
    }
    span(y0, y1, 0xfffae8);
    if ((i & (SUB - 1)) === SUB - 1) for (let v = 0, x = i >> 2; v < H; v++) display.setPixel(x, v, (RB[v] >>> 22) & 255, G[v] >> 6, (RB[v] >> 6) & 255);
  }
}
