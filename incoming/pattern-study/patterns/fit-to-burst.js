// ===== Patternflow pattern =====
// Title:   Fit to Burst
// Family:  fittoburst
// Idea:    One balloon in fat bands of colour, as big as the panel. On the first beat of the bar it bursts. The skin splits between the bands and flies off as a lattice, and the ground changes colour behind it. The next balloon was inside all along, with its bands standing straight. Every drum beat after that blows it bigger and winds the bands tighter, until it fills the panel and goes too. One time in three the knot gives instead, and the balloon gets away and tears round the panel till there is nothing left of it
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 743; the beats are gutgeori jangdan, the twelve-beat Korean drum rhythm, as it is played on the janggu
// Round:   743
// ===============================
// @matrix 64x128
// @knobs Shape=-1..1, Stripes=0..4, Twist=-1..1, Paint=0..1
// Buttons: K1 tap bursts it now, whatever size it has got to
//
// Knob 1: the shape it is blown into, from one drawn in at the waist, through a round one, to three bulges on top of each other
// Knob 2: how many times the five colours go round it, from once, in broad bands, to five times
// Knob 3: how tight the beats wind it, from bands that stay straight to twice as many turns
// Knob 4: the paint, four balloons to a set
//
// The drum plays the balloon. Kung, the left hand, blows. Deok, the right hand, winds
// it up. The roll shakes it, and deong is both hands at once, so it bursts. A skin is
// a shape turned on a lathe: each row of LEDs has one width, and how far round the
// balloon an LED is comes from how far it is across that width. When the skin comes
// off, the strips behind the new balloon are the far side of the old one.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, TICK = 16667, Q = 16384, CX = 32 * 64, CY = 62 * 64, BEAT = 24, PUFFS = 10, RIPS = 30; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the balloon in 64ths of an LED; ticks to a beat; puffs of air behind one that got away, and how many ticks the skin takes to come off
const BAR = [1, 0, 2, 3, 0, 4, 3, 0, 2, 3, 0, 4]; // gutgeori: deong, deok, kung and the roll
const BREATH = [22000, 34000, 43000, 49000, 54000, 58500, 62500, 65536]; // how big each beat blows it, and the first breaths are the biggest
const LOOKS = 4, BANDS = 5, SET = 1 + BANDS, SETS = 4, PAINT = [ // the ground and the bands, for four balloons
  0x20b0e0, 0xfff0d0, 0xffc828, 0xff7820, 0xe82048, 0x700848,
  0xffb018, 0xfff4e0, 0x78e0e8, 0x1098c8, 0x0c48a0, 0x0a1048,
  0xe02850, 0xfff0d0, 0xffd838, 0x60c850, 0x088878, 0x083850,
  0x2838b0, 0xfff0e0, 0xffb0b8, 0xff5088, 0xc01888, 0x480868,

  0x401070, 0xffffff, 0xffe860, 0xffa020, 0xff4030, 0xa00850,
  0x00a090, 0xffffff, 0xffc0d8, 0xff60a8, 0xb02098, 0x400868,
  0xff6030, 0xffffff, 0xa0f0ff, 0x30a8f0, 0x2050d0, 0x181070,
  0x1868c0, 0xffffff, 0xf0ff80, 0x90e030, 0x20a050, 0x085048,

  0xf0c8a0, 0xffffff, 0xf8a090, 0xe84830, 0xa01020, 0x400810,
  0xa01828, 0xffffff, 0xffe0b0, 0xf0b050, 0xb06018, 0x502008,
  0x186058, 0xffffff, 0xffd8b8, 0xf89070, 0xd84030, 0x700818,
  0xe88828, 0xffffff, 0xb8e0d0, 0x48a090, 0x106058, 0x082828,

  0x101838, 0xf8fff0, 0xa8ffe0, 0x10d8c0, 0x0880d0, 0x2830a0,
  0x480828, 0xfff0f0, 0xffb0c8, 0xff4080, 0xc81070, 0x601070,
  0x083028, 0xffffe0, 0xffe060, 0xff9820, 0xe04020, 0x801828,
  0x281048, 0xf8fff0, 0xc0f878, 0x40c870, 0x088888, 0x084878,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const skin = () => ({ on: 0, rx: 0, ry: 0, rt: 0, spin: 0, wind: 0, knot: 0, shape: ints(257), slope: ints(257), wide: ints(257), ramp: ints(BANDS * 32), x0: 0, x1: 0, iw: 0, w: 0, t: 0, off: 0, light: 0, tall: 0, shine: 0, gap: 0 });
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), clock: 0, beat: 0, blown: 0, now: 0, z: 0, zv: 0, aim: 0, old: 0, many: 3, fling: 0, wound: 0, tight: 0, was: 0, bang: 9999, spin: 0, turn: 0, shake: 0, sv: 0, tear: 0, held: 0,
    loose: 0, lx: 0, ly: 0, lh: 0, lz: 0, way: 1, ls: 0, r: 0, a: 0, ring: ints(2), hit: 0,
    sin: ints(1026), arc: ints(258), hyp: ints(258), size: ints(400), round: ints(257), lon: ints(513), lit: ints(513), far: new Uint8Array(32 * 66), ground: ints(32), line: ints(W), skin: [skin(), skin(), skin()],
    puff: Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, age: 99 })) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
  for (let i = 0, v = 1118208; i < 400; i++) s.size[i] = v >> 8, v -= (v >> 4) * 869 >> 12; // each balloon is 2.35 times the one inside it
  for (let i = 0; i <= 256; i++) { const t = (i - 128) * 128; s.round[i] = root(Q * Q - t * t); }
  for (let i = -256; i <= 256; i++) { // across a skin: how far round it is, and how it faces a light up on the left
    const u = i * 64, z = root(Q * Q - u * u);
    polar(s, z, u), s.lon[i + 256] = s.a >= 32768 ? s.a - 65536 : s.a, s.lit[i + 256] = (z * 141 - u * 108) >> 8;
  }
  for (let y = 0; y < 66; y++) for (let x = 0; x < 32; x++) polar(s, x * 64 + 32, y * 64 + 32), s.far[y * 32 + x] = s.r >> 5;
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
function polar(s, x, y) { // how far off and which way round, 65536 to a turn
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  if (!big) { s.r = s.a = 0; return; }
  const q = div(small * 4096, big), i = q >> 4, f = q & 15, { arc, hyp } = s;
  s.r = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  let a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q - a;
  if (x < 0) a = 32768 - a;
  s.a = (y < 0 ? -a : a) & 65535;
}
const rnd = (s, n) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return (s.seed >>> 8) % n; };
function burst(s) { // the outer one goes, and what was in it is the outer one now
  s.old = s.z, s.z -= 65536, s.aim = 15000, s.blown = 0, s.now++, s.held = s.spin, s.was = s.wound, s.wound = 0, s.tight = 3000, s.turn = s.now & 1 ? 500 : -500, s.hit = 0, s.ring[0] = s.ring[1] = 9999;
  s.loose = 0, s.bang = 0;
  if (s.now > 1 && s.now % 3 === 2 && s.old > 40000) { s.loose = 1, s.lx = CX * 4, s.ly = CY * 4, s.lh = -Q, s.lz = s.old, s.way = rnd(s, 2) ? 1 : -1, s.ls = s.spin, s.turn = s.turn > 0 ? 200 : -200; return; } // the knot gives
  s.tear = rnd(s, 18000) - 9000;
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (++s.clock >= BEAT) s.clock = 0, s.beat = (s.beat + 1) % 12;
  if (s.tapped && s.bang > 60) s.tapped = s.clock = s.beat = 0;
  if (!s.clock) {
    const b = BAR[s.beat];
    if (b === 1) burst(s);
    else if (b) s.aim = BREATH[s.blown], s.blown = Math.min(s.blown + 1, 7);
    if (b > 1) s.tight = Math.min(65536, s.tight + (b === 2 ? 13500 : 6300)); // and every beat winds it up
    if (b === 3) s.zv += 800, s.ring[s.hit] = 0, s.hit ^= 1;
    if (b === 2) s.turn += s.turn > 0 ? 260 : -260;
    if (b === 4) s.sv += 1500;
  }
  s.zv += ((s.aim - s.z) * 2002 >> 16) - (s.zv * 7600 >> 16), s.z = Math.min(s.z + s.zv, 81920);
  s.wound += div(s.tight - s.wound, 9);
  s.turn += ((s.turn > 0 ? 122 : -122) - s.turn) * 2403 >> 16, s.spin = (s.spin + s.turn) & 0xffffff;
  s.sv -= (s.shake * 2913 >> 16) + (s.sv * 3277 >> 16), s.shake += s.sv;
  if (s.bang < 9999) s.bang++;
  for (let i = 0; i < 2; i++) if (s.ring[i] < 9999) s.ring[i]++;
  for (const p of s.puff) if (p.age < 99) p.age++;
  if (s.loose) { // it goes where its neck pushes it, and turns back when it is too far out
    const t = ++s.loose, go = clip((t - 6) * 22, 0, Math.min(450, 690 - s.many * 80));
    if (t > 27) {
      s.lh += s.way * (620 + (sine(s, t * 760) * 480 >> 14));
      const dx = CX * 4 - s.lx, dy = CY * 4 - s.ly, out = Math.max(div(Math.abs(dx) * 10, 256), div(Math.abs(dy) * 5, 256));
      if (out > 256) { polar(s, dx, dy); const d = ((s.a - s.lh + 32768) & 65535) - 32768; s.lh += d * Math.min(out, 512) >> 12; }
    }
    s.lx += cosine(s, s.lh) * go >> 14, s.ly += sine(s, s.lh) * go >> 14;
    s.lz -= t < 24 ? 3000 : 520, s.ls = (s.ls + 60) & 0xffffff;
    if (t > 20 && t % 7 === 0) { const p = s.puff[div(t, 7) % PUFFS], r = 100 + (s.size[clip((81920 - s.lz) >> 10, 0, 398)] * 5 >> 2); p.x = s.lx - (cosine(s, s.lh) * r >> 12), p.y = s.ly - (sine(s, s.lh) * r >> 12), p.age = 0; } // the air it leaves behind
    if (t > 150) s.loose = 0;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // it opens with the last breath in it
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want);
    s.beat = 11, s.ring[0] = s.ring[1] = 9999, s.clock = 1, s.blown = 7, s.z = 60300, s.aim = 65536, s.turn = -200, s.wound = s.tight = 62000, s.spin = rnd(s, 65536);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
function paint(s, n, j) { // colour j of balloon n
  const at = s.k[3] * (SETS - 1), set = Math.min(SETS - 2, at >> 8), i = ((n + LOOKS) % LOOKS) * SET + j;
  return mix(PAINT[set * LOOKS * SET + i], PAINT[(set + 1) * LOOKS * SET + i], clip((at - set * 256 - 96) * 4, 0, 256));
}
function blow(s, l, z, n, wound, more) { // skin l, balloon n, as big as z says and wound up this far
  const q = Math.max((81920 - z) >> 10, 0), r = q > 398 ? 0 : s.size[q] - (((s.size[q] - s.size[q + 1]) * ((81920 - z) & 1023)) >> 10), { shape, slope } = l, { round } = s;
  l.on = r > 100 ? 1 : 0;
  if (!l.on) return;
  const k = s.k[0];
  for (let i = 0; i <= 256; i++) { // the shape it is turned to
    const t = (i - 128) * 128, tt = (t * t) >> 14, b = Q - 3 * tt;
    let w = round[i];
    if (k > 0) w += ((root(w << 14) - w) * k * 5) >> 11, w -= ((w * ((Q - cosine(s, t * 6)) >> 7)) >> 8) * k * 106 >> 16;
    w = (w * (Q - ((t * 33) >> 8) - ((tt * 13) >> 8))) >> 14;
    if (k < 0 && b > 0) w += ((w * ((b * b) >> 20)) >> 8) * k * 148 >> 16;
    shape[i] = w;
  }
  for (let i = 0; i <= 256; i++) slope[i] = (shape[Math.min(i + 2, 256)] - shape[Math.max(i - 2, 0)]) * (i < 2 || i > 254 ? 2 : 1) * 32;
  const tall = Q + ((clip(r - 1280, 0, 2304) * 692) >> 8) + (k > 0 ? k * 20 : k * -14);
  let rx = r - (k > 0 ? (r * k) >> 10 : 0);
  if (rx > 1984) rx = 1984 + div(704 * (rx - 1984), rx - 1984 + 896);
  l.rx = (rx + ((rx * s.shake) >> 17)) * more >> 8, l.ry = Math.min(3904, (r * (tall >> 4)) >> 10), l.ry = (l.ry - ((l.ry * s.shake) >> 18)) * more >> 8;
  l.rt = div(Q << 8, l.ry), l.knot = 64 + (l.rx >> 3), l.wind = ((wound >> 4) * (256 + s.k[2]) * (n & 1 ? -1 : 1)) >> 4; // over half its height, 65536 to a set of bands
  for (let j = 0; j < BANDS; j++) {
    const c = paint(s, n, 1 + j), d = mix(c, 0x180038, 150);
    for (let i = 0; i < 32; i++) l.ramp[j * 32 + i] = i < 13 ? mix(d, c, i * 20) : mix(c, 0xffffff, i > 22 ? (i - 22) * 7 : 0);
  }
}
function row(s, l, py) { // where a row of LEDs cuts skin l
  const dy = py - CY, { shape } = l;
  l.w = 0;
  if (!l.on || dy >= l.ry || dy <= -l.ry) return 0;
  const t = l.t = (dy * l.rt) >> 8, at = t + Q, i = at >> 7, f = at & 127, w = l.w = (l.rx * (shape[i] + (((shape[i + 1] - shape[i]) * f) >> 7))) >> 14;
  if (w < 40) { l.w = 0; return 0; }
  l.iw = div(256 << 14, w), l.x0 = Math.max(0, (CX - w - 32) >> 6), l.x1 = Math.min(W - 1, (CX + w + 31) >> 6);
  const m = clip(div(l.slope[i] * (l.rx >> 3), l.ry >> 3), -32768, 32768), n = root(Q * Q + m * m);
  l.light = div(m * 72, n >> 8), l.tall = div(Q * 256, n), l.off = ((t * l.wind) >> 14) + l.spin * Math.min(s.many, 3);
  const v = t + 9200;
  l.shine = root(6250000 - v * v) >> 6; // half as wide as the light that shines on it is in this row
  return 1;
}
function lay(s, l, back) { // one side of skin l, over what is behind it
  const { line, lon, lit, many } = s, { w, iw, ramp, gap } = l;
  let u = clip(((l.x0 * 64 - CX) * iw) >> 14, -256, 256), p = lon[u + 256];
  for (let x = l.x0; x <= l.x1; x++) {
    const v = clip(((x * 64 + 64 - CX) * iw) >> 14, -256, 256), next = lon[v + 256], mid = (u + v) >> 1, q = mid > 240 ? p : next; // the last LED before it goes out of sight takes the band next to it
    if (mid < -240) p = next;
    const len = (q - p) * many, lo = ((back ? 32768 - q : p) * many + l.off) & 65535;
    let edge = Math.min(256, (w - Math.abs(x * 64 + 32 - CX) + 32) << 2);
    u = v, p = next;
    if (edge <= 0) continue;
    const shade = back ? 6 : clip((((lit[mid + 256] * l.tall) >> 8) + l.light + 7400) >> 10, 0, 31), at = lo * BANDS, i = at >> 16, e = (at & 65535) + len * BANDS;
    let tint = ramp[i * 32 + shade];
    if (e > 65536) { // more than one band in it
      const f = div((e - 65536) * 256, len * BANDS), j = i + 1 === BANDS ? 0 : i + 1;
      tint = e < 131072 ? mix(tint, ramp[j * 32 + shade], f) : ramp[j * 32 + shade];
    }
    if (gap) { // the skin has split between the bands
      const c = Math.abs((((lo + (len >> 1)) * BANDS) & 65535) - 32768), a = 32768 - gap - c;
      if (a <= 0) continue;
      edge = Math.min(edge, 64 + (a >> 5));
    } else if (l.shine) { const a = l.shine - Math.abs(mid + 122); if (a > 0) tint = mix(tint, 0xffffff, Math.min(a * 18, 232)); }
    line[x] = edge >= 256 ? tint : mix(line[x], tint, edge);
  }
}
function knot(s, l, py) {
  const d = py - CY - l.ry;
  if (!l.on || d < -32 || d > l.knot || l.rx < 420) return;
  const w = 70 + ((d * 180) >> 8);
  for (let x = Math.max(0, (CX - w - 32) >> 6), to = Math.min(W - 1, (CX + w + 31) >> 6); x <= to; x++) { const a = clip((w - Math.abs(x * 64 + 32 - CX) + 32) << 2, 0, 256); s.line[x] = mix(s.line[x], l.ramp[96 + (d > (l.knot >> 1) ? 17 : 11)], a); }
}
function flying(s, l, py) { // the one that got away
  const { line, lon, lit, many } = s, { wide, shape } = l, c = cosine(s, s.lh + Q), d = sine(s, s.lh + Q), cx = s.lx >> 2, cy = s.ly >> 2, R = Math.max(l.ry + l.knot, l.rx) + 32, dy = py - cy;
  if (!l.on || dy > R || dy < -R) return;
  for (let x = Math.max(0, (cx - R) >> 6), to = Math.min(W - 1, (cx + R) >> 6); x <= to; x++) {
    const dx = x * 64 + 32 - cx, px = (dx * c + dy * d) >> 14, y = (dy * c - dx * d) >> 14;
    if (y >= l.ry) {
      const e = y - l.ry, a = clip((56 + ((e * 180) >> 8) - Math.abs(px) + 32) << 2, 0, 256);
      if (e < l.knot && a) line[x] = mix(line[x], l.ramp[96 + 13], a);
      continue;
    }
    if (y <= -l.ry) continue;
    const t = (y * l.rt) >> 8, i = (t + Q) >> 7, w = (l.rx * shape[i]) >> 14, edge = clip((w - Math.abs(px) + 32) << 2, 0, 256);
    if (!edge || w < 40) continue;
    const u = clip((px * wide[i]) >> 14, -256, 256), v = t + 9200, len = (wide[i] * many * BANDS) >> 3, at = ((lon[u + 256] * many + ((t * l.wind) >> 14) + l.spin * Math.min(many, 3)) & 65535) * BANDS, b = at >> 16, e = (at & 65535) - 65536 + len, shade = clip((lit[u + 256] + 7400) >> 10, 0, 31);
    let tint = l.ramp[b * 32 + shade];
    if (e > 0) tint = mix(tint, l.ramp[(b + 1 === BANDS ? 0 : b + 1) * 32 + shade], Math.min(256, div(e * 256, len)));
    if (v < 2500 && v > -2500 && u < -80) { const a = (root(6250000 - v * v) >> 6) - Math.abs(u + 122); if (a > 0) tint = mix(tint, 0xffffff, Math.min(a * 18, 232)); }
    line[x] = mix(line[x], tint, edge);
  }
}
function air(s, py) {
  const { line } = s;
  for (const p of s.puff) if (p.age < 32) {
    const r = 150 + p.age * 9, dy = py - (p.y >> 2), cx = p.x >> 2, h = root(r * r - dy * dy), much = 200 - p.age * 6;
    if (h) for (let x = Math.max(0, (cx - h) >> 6), to = Math.min(W - 1, (cx + h) >> 6); x <= to; x++) line[x] = mix(line[x], 0xffffff, (much * clip(h - Math.abs(x * 64 + 32 - cx) + 32, 0, 64)) >> 6);
  }
}
export function draw(display, params) {
  const s = params.st, { line, ground, far, ring, bang } = s, [now, rip, gone] = s.skin;
  s.many = 1 + ((s.k[1] + 128) >> 8), s.fling = clip(300 - s.many * 40 - (Math.abs(s.k[2]) >> 1), 40, 230);
  blow(s, now, s.z, s.now, s.wound, 256), now.spin = s.spin, now.gap = 0;
  rip.on = gone.on = 0;
  if (s.loose) {
    blow(s, gone, s.lz, s.now - 1, div(s.was * clip(40 - s.loose, 4, 40), 40), 256), gone.spin = s.ls, gone.rx = (gone.rx * 218) >> 8; // its bands unwind as the air goes out
    for (let i = 0; i <= 256; i++) gone.wide[i] = div(256 << 14, Math.max(40, (gone.rx * gone.shape[i]) >> 14));
  } else if (bang < RIPS) blow(s, rip, s.old, s.now - 1, s.was, 256 + div(bang * bang * s.fling, 256) + bang * 3), rip.spin = s.held;
  const fresh = paint(s, s.now, 0), stale = paint(s, s.now + 3, 0), wipe = s.loose ? bang * 5 : bang * 9; // half LEDs
  for (let i = 0; i < 32; i++) ground[i] = mix(fresh, 0xffffff, i * 4);
  const out = now.rx >> 5, r0 = ring[0] * 4 + out, r1 = ring[1] * 4 + out, wiping = wipe < 160, a0 = clip(44 - ring[0], 0, 31), a1 = clip(44 - ring[1], 0, 31);
  for (let y = 0; y < H; y++) {
    const py = y * 64 + 32, v = (y < 62 ? 61 - y : y - 62) * 32;
    for (let x = 0; x < W; x++) {
      const d = far[v + (x < 32 ? 31 - x : x - 32)];
      let a = 0;
      if (a0) { const e = r0 - d; if (e > 0 && e < 24) a = a0; }
      if (a1) { const e = r1 - d; if (e > 0 && e < 24 && a1 > a) a = a1; }
      line[x] = wiping && d >= wipe ? stale : ground[a];
    }
    const split = row(s, rip, py); // the skin comes off in strips, and the far side of it behind the new one
    if (split) rip.gap = clip(bang * 1700 - (Math.abs(rip.t - s.tear) >> 1), 0, 32768), rip.gap && lay(s, rip, 1);
    if (s.loose || s.now % 3 === 2) air(s, py);
    knot(s, now, py);
    if (row(s, now, py)) lay(s, now, 0);
    if (split) lay(s, rip, 0);
    if (s.loose) flying(s, gone, py);
    for (let x = 0; x < W; x++) { const c = line[x]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
  }
}
