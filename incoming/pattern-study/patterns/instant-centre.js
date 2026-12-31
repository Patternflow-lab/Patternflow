// ===== Patternflow pattern =====
// Title:   Instant Centre
// Family:  instant-centre
// Idea:    Flat plates lie on one another and swing about on springs. Nothing
//          is lit but the rubbing. An LED shows how fast the topmost plate there
//          slides over the one beneath it, orange where it slides one way and
//          violet where it slides the other. Two plates that turn unlike each
//          other always have one place where they do not slide at all, and a
//          dark band runs through it. When both turn alike for a moment that
//          place is off at infinity, both are one colour from edge to edge, and
//          the band comes back in from the other side. A plate presses hardest
//          along its edge, so the edges glow first.
//          (The instant centre of two moving bodies, and the pressure under a
//          flat punch. Both from memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 809, sheet 811
// Round:   811
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Plates=0..4, Round=0..1, Slots=0.06..1
// Buttons: K1 tap knocks the top plate round, and each one under it the other way
//
// Knob 1: Fan. How far the plates are fanned out. Down here all the edges run alike, no plate can turn, and each is one slanting band of one colour that swells and goes dark. The first click tilts them against each other. On the way up they fan out round their middles and dark bands come in between the colours. Past the middle the edges draw together, and up there they spread from one place that roams, like shafts of light. A tap knocks the top plate round and the ones under it the other way by turns, and the bands sweep across all of them
// Knob 2: Plates. How many plates there are. Down here there are two, and one long edge cuts the panel into two great faces. On the way up plate after plate slides in from beyond the panel and lies on top. Up there six cut one another into slivers
// Knob 3: Round. How far the edges are bent. Down here they are straight. On the way up they bow, and up there every plate is a disc as wide as the panel, and what is left of one behind the next is a crescent
// Knob 4: Slots. How wide the slots in the plates are. Down here there are none. The first click tears them open in every plate, from its middle out to its ends. On the way up they widen and show what slides below. Up there only bars are left, and they lie across one another like a loose weave
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const N = 6; // the plates, the first of them under all the others and as large as the panel
const TILT = 834000; // which way an edge faces with K1 down, 4194304 to a turn
const ANG = [0, -1250000, 480000, 1400000, -300000, 860000]; // how far round from there each plate hangs
const ASIDE = [0, 4, -6, 6, -4, 8], MEET = 200; // how far to the side, LEDs, and how much of the way they come together with K1 up, 256 to all
const PULL = [230, 333, 179, 282, 205, 358], TURN = [104, 80, 118, 92, 130, 98]; // how hard the springs pull each back across the panel, 256 to one, and how hard they turn it back
const ARM = 352, TIE = 90, TWIST = 199; // how far from its middle each is tied to the next, 16 to an LED, how hard, 256 to one, and how far that turns it
const HEAT = 158900; // how much each moves at a time, all together. The springs hand it from one to another
const WEIGHT = 25; // the plates are heavy. A hand on the first two knobs gets them going over this long, 1024 to a second, and not in one jerk
const PUSH = 8000, LAST = 38, LAG = 9; // how hard a knock is, how many steps it lasts and how many go by before the next plate down has it
const DRAG = [44, 86]; // how much slower they go for every plate past the fourth and with the slots open, 256 to not at all
const DIP = 52; // how fast an edge draws back when it begins to bend, LEDs. It gets a seventh of that far and comes back as it closes
const GAP = 896; // from one slot to the next, 16 to an LED
const TORN = 2400, RIP = 85; // how far from the middle of a plate a slot goes when it is through from end to end, 16 to an LED, and how fast it sets out. A tear runs by itself and the farther it is the faster
const ALONG = 28; // how much of a slide along the edge counts, 256 to all of one across it
const INK = [[[0, 0, 0], [40, 8, 96], [130, 60, 230], [236, 220, 255]], [[0, 0, 0], [96, 16, 0], [250, 120, 16], [255, 242, 200]]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), at: new Int32Array(2), rip: 0, on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, hit: 999, way: 0, hard: 0, many: 4, pace: 256,
    x: new Int32Array(N), y: new Int32Array(N), q: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N), w: new Int32Array(N),
    fx: new Int32Array(N), fy: new Int32Array(N), fq: new Int32Array(N),
    tone: [new Uint32Array(1024), new Uint32Array(1024)], rim: new Int32Array(2048), row: Array.from({ length: N }, () => new Int16Array(W).fill(2047)), key: new Int32Array(W),
    plate: Array.from({ length: N + 1 }, () => ({ c: 0, s: 0, x: 0, y: 0, vx: 0, vy: 0, w: 0, u: 0, far: 0 })),
  };
  for (let i = 0; i < 1024; i++) {
    const m = min(3071, div(i * i * 800, div(i * i, 4) + 20 * i + 4000)), j = m >> 10, f = m & 1023; // slow slides are nearly dark and the light runs up to the palest only slowly
    for (let z = 0; z < 2; z++) for (let t = 0; t < 3; t++) s.tone[z][i] += (INK[z][j][t] + (((INK[z][j + 1][t] - INK[z][j][t]) * f) >> 10)) * 256 ** t;
  }
  for (let i = 0; i < 2048; i++) { // how hard a plate presses, so far in from its edge, 16 to an LED, and 256 to as hard as in the middle of a large one
    let r = 0;
    for (let b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= (i + 16) * 64) r += b;
    s.rim[i] = 256 + div(768 * 32, r);
  }
  for (let i = 0; i < N; i++) s.vx[i] = (deal(s, 49) - 24) * 4096, s.vy[i] = (deal(s, 49) - 24) * 4096, s.w[i] = (deal(s, 141) - 70) * 6675;
  for (let i = 0; i < 2000; i++) step(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

function step(s) { // each is held by springs of its own and by one to the next plate, off its middle, so that a slide turns it and a turn slides it
  const { x, y, q, vx, vy, w, fx, fy, fq } = s;
  for (let i = 0; i < N; i++) fx[i] = -(((x[i] >> 4) * PULL[i]) >> 4), fy[i] = -(((y[i] >> 4) * PULL[(i + 3) % N]) >> 4) * 3 >> 2, fq[i] = -TURN[i] * sine((q[i] >> 6) & 65535);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, p = (q[i] >> 6) & 65535, r = (q[j] >> 6) & 65535;
    const ax = (ARM * sine((p + 16384) & 65535)) >> 14, ay = (ARM * sine(p)) >> 14, bx = -((ARM * sine((r + 16384) & 65535)) >> 14), by = -((ARM * sine(r)) >> 14);
    const dx = ((x[j] - x[i]) >> 8) + bx - ax + 2 * ARM, dy = ((y[j] - y[i]) >> 8) + by - ay;
    fx[i] += dx * TIE, fy[i] += dy * TIE, fq[i] += (ax * dy - ay * dx) * TWIST >> 6;
    fx[j] -= dx * TIE, fy[j] -= dy * TIE, fq[j] -= (bx * dy - by * dx) * TWIST >> 6;
  }
  const heat = HEAT * s.many;
  let all = 0;
  for (let i = 0; i < N; i++) {
    vx[i] += fx[i] >> 7, vy[i] += fy[i] >> 7, w[i] += fq[i] >> 7;
    const a = vx[i] >> 8, b = vy[i] >> 8, c = div(w[i], 2300);
    if (i < s.many) all += a * a + b * b + c * c;
  }
  if (s.hit < 999) { // a knock turns each plate against the ones over and under it, and the next knock turns them back
    const t = ++s.hit;
    if (all < ((heat * 3) >> 16) * s.pace * s.pace) for (let i = 0; i < N; i++) {
      const at = t - max(0, s.many - 1 - i) * LAG;
      if (at <= 0 || at > LAST) continue;
      w[i] += (i + s.way & 1 ? s.pace : -s.pace) * ((s.hard * sine(div(at * 32768, LAST + 1))) >> 20);
    }
  }
  const some = div((max(-3 * heat, heat - all) >> 4) * 77 >> 4, heat >> 8); // they lose what is over and gain what is missing
  for (let i = 0; i < N; i++) {
    vx[i] += ((vx[i] >> 3) * some) >> 11, vy[i] += ((vy[i] >> 3) * some) >> 11, w[i] += ((w[i] >> 5) * some) >> 9;
    x[i] += vx[i] >> 7, y[i] += vy[i] >> 7, q[i] += w[i] >> 7;
  }
}

const plates = (k) => k < 131072 ? 8192 + (k >> 4) : 16384 + ((k - 131072) >> 4); // how many there are, 4096 to one

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  for (let i = 0; i < 2; i++) {
    const d = s.k[i] - s.at[i];
    if (d) s.at[i] = !s.on || mag(d) < 128 ? s.k[i] : s.at[i] + div(d * t, t + WEIGHT);
  }
  const open = Math.floor(clip(v[3] ?? 0.06, LOW[3], TOP[3]) * 65536 + 0.5) > 3932, run = ((RIP + (s.rip >> 3) + ((s.k[3] - 3932) >> 7)) * t) >> 5;
  s.rip = !s.on ? (open ? TORN : 0) : open ? min(TORN, s.rip + run) : max(0, s.rip - run);
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[0]) s.hard = (PUSH * min(256, s.hit * 2)) >> 8, s.hit = 0, s.way ^= 1; // one that comes within a second of the last is softer
  const n = plates(s.at[1]), pace = s.pace = 256 - ((max(0, n - 16384) * DRAG[0]) >> 12) - ((min(16384, s.k[3] - 3932) * DRAG[1]) >> 14); // the more of them there are and the more is cut away, the harder they rub
  for (s.left += t * pace; s.left >= STEP * 256; s.left -= STEP * 256) step(s);
}

function lie(s, n) { // where each plate is and how fast it goes
  const { plate } = s, fan = 65536 + s.at[0] - (max(0, s.at[0]) >> 2), swing = div(wide(fan, 196608 - fan, 16), 2), apart = 256 - ((max(0, s.at[0]) * MEET) >> 16);
  for (let i = 0; i < s.many; i++) {
    const z = plate[i], turn = (TILT + wide(ANG[i], fan, 16) + wide(s.q[i], swing, 16)) >> 6;
    z.c = sine((turn + 16384) & 65535) >> 2, z.s = sine(turn & 65535) >> 2, z.w = (wide(s.w[i], swing, 16) * 201) >> 15;
    z.x = (32 + ASIDE[i]) * 256 + (s.x[i] >> 4), z.y = div((i * 4096 - 492) * 32768, n) + (s.y[i] >> 4), z.vx = s.vx[i] >> 4, z.vy = s.vy[i] >> 4;
  }
  const dip = (wide(wide(s.k[2], 65536 - s.k[2], 16), 65536 - s.k[2], 16) * DIP) >> 8;
  const { x, y, vx, vy } = plate[1]; // where they all come to with K1 up
  for (let i = 0; i < s.many; i++) {
    const z = plate[i], late = max(0, i * 4096 - n + 4096);
    z.x = x + (((z.x - x) * apart) >> 8), z.y = y + (((z.y - y) * apart) >> 8);
    z.vx = vx + (((z.vx - vx) * apart) >> 8) + ((z.w * z.y) >> 12), z.vy = vy + (((z.vy - vy) * apart) >> 8) - ((z.w * z.x) >> 12);
    const far = late && (((max(-z.x * z.c, (W * 256 - z.x) * z.c) >> 12) + (max(-z.y * z.s, (H * 256 - z.y) * z.s) >> 12)) * late) >> 12; // the last one comes in over the corner it faces
    z.x += ((far + dip) * z.c) >> 12, z.y += ((far + dip) * z.s) >> 12, z.far = (far >> 4) + GAP * 8 + 96;
  }
}

const cross = (p, q, m) => { // of two colours, 256 to all of the first
  const o = 256 - m;
  return ((((p & 0xff00ff) * m + (q & 0xff00ff) * o) >>> 8) & 0xff00ff) | ((((p & 0xff00) * m + (q & 0xff00) * o) >>> 8) & 0xff00);
};
function shade(s, a, b, near) { // the light of a slide that goes so fast across the edge and so fast along it, so far in from it
  const over = a >> 12, fast = mag(over), along = mag(b) >> 12;
  const l = min(1023, ((fast + along) * s.rim[near]) >> 14);
  return fast >= 1024 ? s.tone[over > 0 ? 1 : 0][l] : cross(s.tone[1][l], s.tone[0][l], 128 + (over >> 3));
}
function edge(s, x) { // an LED that an edge goes through. It has a share of what is on either side
  const { plate, row, key } = s, on = key[x];
  let rb = 0, g = 0, rest = 256;
  for (let i = N - 1; rest > 0; i--) {
    if (!((on >> i) & 1)) continue;
    const z = plate[i], near = row[i][x];
    let part = (on >> (8 + i)) & 1 ? (rest * (near + 8)) >> 4 : rest;
    rest -= part;
    for (let j = i - 1; part > 0; j--) {
      if (j >= 0 && !((on >> j) & 1)) continue;
      const o = plate[j < 0 ? N : j], f = j >= 0 && (on >> (8 + j)) & 1 ? (part * (row[j][x] + 8)) >> 4 : part;
      part -= f;
      const dx = z.u - o.u, dy = z.vy - o.vy, dw = z.w - o.w;
      const v = shade(s, dx * z.c + dy * z.s + ((dw * z.s) >> 4) * x, ((dy * z.c - dx * z.s) >> 8) * ALONG + ((dw * z.c) >> 12) * ALONG * x, max(0, near));
      rb += (v & 0xff00ff) * f, g += (v & 0xff00) * f;
    }
  }
  return ((rb >>> 8) & 0xff00ff) | ((g >>> 8) & 0xff00);
}

const torn = (past, slot) => max(past, past >> 2, -slot); // how far off a slot is that has torn so far. Before its tip it is as wide as it will be, and it runs to a point

export function draw(display, params) {
  const s = params.st, { k, row, plate, key, rip } = s, n = plates(s.at[1]);
  const flat = 65536 - k[2], bend = ((65536 - wide(flat, flat, 16)) * 3300) >> 16, cut = k[3] - 3932; // half of how sharply the edges are bent
  const slot = ((cut * 262) >> 16) + min(9, cut >> 7), tip = rip - 64; // half of how wide the slots are, and how far from the middle of a plate they have torn, 16 to an LED
  s.many = min(N, (n + 4095) >> 12);
  lie(s, n);
  const put = (x, y, v) => display.setPixel(x, y, v & 255, (v >> 8) & 255, (v >> 16) & 255);
  for (let y = 0; y < H; y++) {
    key.fill(1), plate[0].u = plate[0].vx - ((plate[0].w * y) >> 4);
    for (let i = 1; i < s.many; i++) { // how far in from the edge of each plate every LED of the row is, 16 to an LED
      const z = plate[i], line = row[i], u = -z.x, v = y * 256 - z.y, da = z.c * 64;
      z.u = z.vx - ((z.w * y) >> 4);
      let a = (u * z.c + v * z.s) >> 2;
      if (max(a, a + da * (W - 1)) >> 14 <= -8) continue;
      const b = (v * z.c - u * z.s) >> 2; // and how far along it
      let e = a, d = da;
      if (bend) e -= wide((u >> 4) * (u >> 4) + (v >> 4) * (v >> 4), bend, 8), d -= bend + ((u * bend) >> 7);
      for (let x = 0; x < W; x++, a += da, e += d, d -= 2 * bend) {
        let near = e >> 14;
        if (rip) near = min(near, mag(((a >> 14) + z.far) % GAP - GAP / 2) + (rip < TORN ? torn(mag((b - z.s * 64 * x) >> 14) - tip, slot) : -slot));
        if (near > -8) line[x] = min(near, 2047), key[x] |= near < 8 ? 257 << i : 1 << i;
      }
    }
    for (let x = 0; x < W;) { // the topmost plate there is and the one beneath it, or the panel, which lies still
      const on = key[x], i = 31 - Math.clz32(on & 255), under = (on & 255) ^ (1 << i), j = under ? 31 - Math.clz32(under) : N;
      if ((on >> 8) & ((1 << i) | (1 << j))) { put(x, y, edge(s, x)), x++; continue; }
      const z = plate[i], o = plate[j], line = row[i], dx = z.u - o.u, dy = z.vy - o.vy, dw = z.w - o.w; // how fast it slides over that, 256 to an LED a second
      const da = (dw * z.s) >> 4, db = ((dw * z.c) >> 12) * ALONG;
      let a = dx * z.c + dy * z.s + da * x, b = ((dy * z.c - dx * z.s) >> 8) * ALONG + db * x;
      do put(x, y, shade(s, a, b, line[x])), a += da, b += db; while (++x < W && key[x] === on);
    }
  }
}
