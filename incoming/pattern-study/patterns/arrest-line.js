// ===== Patternflow pattern =====
// Title:   Arrest Line
// Family:  arrest-line
// Idea:    WIP
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 807, sheet 809
// Round:   809
// ===============================
// @matrix 64x128
// @knobs Tilt=0..1, Hold=0..4, Reach=0..1, Seams=0.06..1
// Buttons: K2 tap knocks a ring of it loose
//
// Knob 1: Tilt.
// Knob 2: Hold.
// Knob 3: Reach.
// Knob 4: Seams.
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8333; // microseconds
const NX = 17, NY = 33, NN = NX * NY; // where the seams run is worked out at every fourth LED
const PULL = 64, THICK = 640, OUT = 16384, SINK = 52; // how hard an LED pulls the next one along, 1024 to all, how much of the swing is lost in a step, 65536 to all, and how hard it is drawn back to level
const LONG = [4681, 3745], PUSH = [330, 40], BEAT = [1161, 932]; // the two swells that keep it moving: how far round they are from one LED to the next and from one step to the next, 65536 to a turn, and how hard they push
const ROUND = [12400, -8900], AWAY = [1360, 1840]; // how fast the places they come from go round, 268435456 to a turn in a step, and how far off they are, 16 to an LED
const PACE = 1223, GRIP = 180, EVEN = 19, HOME = 65; // how far the seams go in a step where it is calm, 1048576 from one to the next, how much of that is lost where it is rough, 256 to all, and how they are kept in line
const COUNT = [1229, 3277], HOLD = [34078, 15073, 4260]; // how many seams there are down the panel, 1024 to one, and half of how much of the way between two of them is loose with K2 down, where it opens and up, 65536 to all
const BEND = [2304, 11264], NODES = 8; // how far a seam reaches up and down, 256 to an LED, with K3 down and how much further up there
const LAST = 14, HARD = 2600, BROAD = 8; // how many steps a knock takes, how hard it is and how broad
const KNOCKS = 4, RING = 5, SPAN = [176, 80]; // how fast a ring goes out, how wide it is and how wide its edge, 16 to an LED
const COLD = [[26, 8, 40], [120, 70, 120], [235, 175, 180], [255, 246, 236]], HOT = [[0, 0, 0], [0, 14, 100], [24, 60, 255], [150, 200, 255]];
const TILT = 2867, NEAR = 36; // how far the sheet leans back, 4096 to lying flat, and how much of its foot goes by under the eye
const CREST = [180, 60, 110]; // how much light a crest takes from how high it is and from how it slopes, and how much of it stays dark
const LAMP = [845, 1306]; // which way the light falls, 1024 to one

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, clock: 0,
    u: new Int16Array(W * H), v: new Int16Array(W * H), m: new Int16Array(W * H), age: new Uint8Array(W * H),
    a: new Uint8Array(W * H), b: new Uint8Array(W * H), d: new Int32Array(NN), was: new Int32Array(NN),
    seam: new Int32Array(NN), edge: new Int32Array(NN), far: [new Int32Array(NN), new Int32Array(NN)], loose: new Int32Array(NN),
    ring: [], next: 0, sway: [], bend: new Int32Array(NODES), beat: [0, 0], from: [0, 0], live: 0, hit: 0, hx: 0, hy: 0, bump: new Int16Array(BROAD * BROAD),
    push: [new Int16Array(256), new Int16Array(256)], soft: new Int16Array(1024), cold: new Uint32Array(513), hot: new Uint32Array(513), lie: new Int32Array(512), row: [new Uint32Array(W), new Uint32Array(W)],
  };
  for (let i = 0; i < 256; i++) for (let j = 0; j < 2; j++) s.push[j][i] = (sine(i * 256) * PUSH[j]) >> 14;
  for (let i = 0; i < 1024; i++) { const l = (i - 512) * 16, q = root(1048576 + l * l, 1024 + mag(l)); s.soft[i] = div(l * 1024, q); } // a slope, 1024 to one, and how much light it takes, short of 1024
  for (let i = 0; i < 512; i++) s.lie[i] = (s.soft[(i >> 1) + 384] * 164) >> 10;
  for (let i = 0; i <= 512; i++) s.cold[i] = tone(COLD, i), s.hot[i] = tone(HOT, i);
  for (let i = 0; i < NODES; i++) s.sway.push([deal(s, 65536), 1420 + deal(s, 1700), deal(s, 65536), 620 + deal(s, 560)]);
  for (let i = 0; i < KNOCKS; i++) s.ring.push({ r: 99999, d: new Int32Array(NN) });
  s.from[0] = deal(s, 65536), s.from[1] = deal(s, 65536), s.clock = deal(s, 65536) * 16;
  for (let i = 0; i < BROAD * BROAD; i++) s.bump[i] = div((BROAD * BROAD - i) * (BROAD * BROAD - i) * HARD, BROAD ** 4);
  const k = [0, 131072, 0, 3932];
  for (let i = 0; i < 4; i++) s.k[i] = k[i];
  for (let i = 0; i < 260; i++) map(s, 4), move(s, 4);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const slow = (s, rate) => sine((Math.imul(s.clock, rate) >>> 12) & 65535); // 268435456 to a turn
const root = (n, r) => { for (let i = 0; i < 4; i++) r = (r + div(n, r)) >> 1; return r; }; // from a guess that is not far off
function tone(ink, i) {
  const j = min(2, div(i * 3, 512)), f = i * 3 - j * 512;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (ink[j][z] + (((ink[j + 1][z] - ink[j][z]) * f) >> 9)) << (10 * z);
  return all;
}

function reach(from, x, y) { // how far every fourth LED is from there, 16 to an LED
  let r = 0;
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) {
    const p = i * 64 - x, w = j * 64 - y, n = p * p + w * w + 1;
    r = root(n, q ? max(16, i ? r : from[q - NX]) : max(mag(p), mag(w)) + 16);
    from[q] = r;
  }
}

function map(s, n) { // where the seams are now, and what lies between them, at every fourth LED
  const { d, was, v, seam, edge, bend } = s, [, k2, k3, k4] = s.k;
  let sum = 0;
  for (let q = 0; q < NN; q++) was[q] = d[q];
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) { // a seam goes slower where it is rough
    const z = min(H - 1, j * 4) * W + min(W - 4, i * 4), rough = min(256, (mag(v[z]) + mag(v[z + 1]) + mag(v[z + 2]) + mag(v[z + 3])) >> 5), c = was[q];
    const pull = (i ? was[q - 1] : c) + (i < NX - 1 ? was[q + 1] : c) + (j ? was[q - NX] : c) + (j < NY - 1 ? was[q + NX] : c) - 4 * c;
    d[q] = c + n * (((PACE * (65536 - rough * GRIP)) >> 16) + ((pull * EVEN) >> 10));
    sum += d[q];
  }
  const mean = div(sum, NN), back = mean >= 1048576 ? 1048576 : 0;
  for (let q = 0; q < NN; q++) d[q] -= back + (((d[q] - mean) * n * HOME) >> 16);
  const count = COUNT[0] + wide(k4 - 3932, COUNT[1] * 1090, 26), deep = BEND[0] + ((BEND[1] * (k3 >> 4)) >> 12), half = k2 >> 2;
  s.live = half < 32768 ? HOLD[0] - (((HOLD[0] - HOLD[1]) * (half >> 3)) >> 12) : HOLD[1] - (((HOLD[1] - HOLD[2]) * ((half - 32768) >> 3)) >> 12);
  const own = 3441 + ((6390 * (k3 >> 4)) >> 12), drift = 8847 - ((2949 * (k3 >> 4)) >> 12), t = s.clock;
  for (let i = 0; i < NODES; i++) { // 16384 to one
    const g = s.sway[i], a = sine((g[0] + (Math.imul(t, g[1]) >>> 12)) & 65535), b = sine((g[2] + (Math.imul(t, g[3]) >>> 12)) & 65535);
    bend[i] = (i & 1 ? own : -own) + ((a * drift) >> 14) + ((b * 2949) >> 14);
  }
  const step = 3855 - ((900 * (k3 >> 4)) >> 12), off = (Math.imul(t, 191) >>> 0) & 524287, tilt = 1024 + ((slow(s, 15310) * 1229) >> 14); // how far along it every LED is, 65536 from one bend to the next
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) {
    const x = i * 4, y = j * 4 - 64, c = (((x * 20 + y * 9) * step) >> 2) / 5, at = Math.floor(c) + off + 2097152, e = (at >> 16) & 7, f = (at & 65535) >> 4, g = (((f * f) >> 12) * (12288 - 2 * f)) >> 12;
    const up = bend[e] + (((bend[(e + 1) & 7] - bend[e]) * g) >> 12);
    seam[q] = ((count * (y * 256 + ((deep * up) >> 14) + (((x - 32) * tilt) >> 4))) >> 9) - (d[q] >> 4);
  }
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) { // how steep it is there, and from that how quickly an edge is over: four LEDs
    const a = mag(seam[i < NX - 1 ? q + 1 : q] - seam[i ? q - 1 : q]), b = mag(seam[j < NY - 1 ? q + NX : q] - seam[j ? q - NX : q]);
    edge[q] = div(2097152, max(1600, max(a, b) + ((min(a, b) * 3) >> 3)));
  }
  for (let i = 0; i < 2; i++) { // the two swells come from places that go round outside the panel
    const w = (s.from[i] + (Math.imul(t, ROUND[i]) >>> 12)) & 65535;
    reach(s.far[i], 512 + ((sine((w + 16384) & 65535) * AWAY[0]) >> 14), 1024 + ((sine(w) * AWAY[1]) >> 14));
  }
  s.loose.fill(0);
  for (const g of s.ring) if (g.r < 3200) {
    for (let q = 0; q < NN; q++) s.loose[q] = max(s.loose[q], clip(div((SPAN[0] - mag(g.d[q] - g.r)) * 256, SPAN[1]), 0, 256));
    g.r += RING * n;
  }
  spread(s);
}

function spread(s) { // and at every LED between
  const { seam, edge, loose, live, m, age, a, b } = s, one = s.far[0], two = s.far[1], fade = div(16777216, max(1024, 65536 - 2 * live));
  for (let y = 0, q = 0; y < H; y++) {
    const j = (y >> 2) * NX, w = y & 3, at = (z, i) => z[j + i] * (4 - w) + z[j + NX + i] * w;
    for (let i = 0; i < 16; i++) {
      let p = at(seam, i), e = at(edge, i), l = at(loose, i), f = at(one, i), g = at(two, i);
      const pp = (at(seam, i + 1) - p) >> 2, ee = (at(edge, i + 1) - e) >> 2, ll = (at(loose, i + 1) - l) >> 2, ff = (at(one, i + 1) - f) >> 2, gg = (at(two, i + 1) - g) >> 2;
      for (let x = 0; x < 4; x++, q++, p += pp, e += ee, l += ll, f += ff, g += gg) {
        const r = (p >> 2) & 65535, near = min(r, 65536 - r);
        m[q] = clip(max(((live - near) * (e >> 2)) >> 11, l >> 2), 0, 256);
        age[q] = clip(((r - live) * fade) >> 16, 0, 255); // 255 where it has only just stopped
        a[q] = (f * LONG[0]) >> 14, b[q] = (g * LONG[1]) >> 14;
      }
    }
  }
}

function move(s, n) { // every LED is pulled along by the four beside it, but for those that are held
  const { u, v, m, a, b, beat, push } = s;
  for (; n > 0; n--) {
    beat[0] = (beat[0] + BEAT[0]) & 65535, beat[1] = (beat[1] + BEAT[1]) & 65535, s.clock = (s.clock + 1) | 0;
    const t0 = beat[0] >> 8, t1 = beat[1] >> 8, hard = push[0], more = push[1];
    const far = s.hit ? BROAD * BROAD : 0, now = s.hit * (LAST + 1 - s.hit) * 4; // a knock comes on and goes off again
    if (s.hit) s.hit--;
    const g = (q) => u[q] * 8 + v[q] + (v[q] >> 2);
    for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q++) {
      if (!m[q]) { v[q] = 0; continue; }
      const c = g(q), pull = (x ? g(q - 1) : c) + (x < W - 1 ? g(q + 1) : c) + (y ? g(q - W) : c) + (y < H - 1 ? g(q + W) : c) - 4 * c;
      const thick = x && x < W - 1 && y && y < H - 1 ? THICK : OUT; // what runs up to the rim of the panel leaves it
      const w = (x - s.hx) * (x - s.hx) + (y - s.hy) * (y - s.hy), hit = w < far ? (s.bump[w] * now) >> 8 : 0;
      const z = hit + v[q] - ((v[q] * thick) >> 16) + ((pull * PULL) >> 10) - ((u[q] * SINK) >> 14) + hard[(a[q] - t0) & 255] + more[(b[q] - t1) & 255];
      v[q] = (clip(z, -32000, 32000) * m[q]) >> 8;
    }
    for (let q = 0; q < W * H; q++) u[q] = clip(u[q] + ((v[q] + 4) >> 3), -30000, 30000);
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) {
    const g = s.ring[s.next];
    let x = 0, y = 0;
    for (let i = 0; i < 12; i++) if (x = 12 + deal(s, 40), y = 24 + deal(s, 80), !s.m[y * W + x]) break; // somewhere that is held
    s.next = (s.next + 1) % KNOCKS, g.r = 0, s.hit = LAST, s.hx = x, s.hy = y;
    reach(g.d, x * 16, y * 16);
  }
  s.left += us;
  const n = div(s.left, STEP);
  s.left -= n * STEP;
  map(s, n), move(s, n);
}

const lay = (c, h, f) => (((c & 1023) * (256 - f) + (h & 1023) * f) >> 8) + ((((c >> 10) & 1023) * (256 - f) + ((h >> 10) & 1023) * f) >> 8) * 1024 + (((c >> 20) * (256 - f) + (h >> 20) * f) >> 8) * 1048576;

function shade(s, y, out) { // a row of the sheet: how the light falls on what is held, and the crests of what is not
  const { u, m, age, cold, hot, soft, lie } = s, up = y ? -W : 0, down = y < H - 1 ? W : 0;
  for (let x = 0, q = y * W; x < W; x++, q++) {
    const f = m[q], g = age[q], l = ((u[x < W - 1 ? q + 1 : q] - u[x ? q - 1 : q]) * LAMP[0] - (u[q + down] - u[q + up]) * LAMP[1]) >> 15;
    const h = f ? hot[clip(((soft[clip((u[q] >> 7) + 512, 0, 1023)] * CREST[0] + soft[clip((l >> 1) + 512, 0, 1023)] * CREST[1]) >> 8) - CREST[2], 0, 512)] : 0;
    out[x] = f === 256 ? h : lay(cold[clip(102 + ((((g * g) >> 8) * 282) >> 8) + lie[clip(l + 256, 0, 511)], 0, 512)], h, f);
  }
}

export function draw(display, params) {
  const s = params.st, row = s.row, rest = 65536 - s.k[0], q = wide(65536 - wide(rest, rest, 16), TILT, 16), near = 4096 - q, lift = q * NEAR, whole = 4096 - div(lift, 127);
  const have = [-1, -1];
  for (let y = 0; y < H; y++) {
    const t = 127 - y, size = div(near * 520192, 520192 - t * q), at = 520192 - lift - wide(t * size, whole, 12), j = at >> 12, w = (at >> 4) & 255; // which row of the sheet is seen there, and how much of an LED of it an LED shows, 4096 to one
    for (let i = 0; i < 2; i++) { const z = min(H - 1, j + i); if (have[z & 1] !== z) shade(s, z, row[z & 1]), have[z & 1] = z; }
    const one = row[j & 1], two = row[min(H - 1, j + 1) & 1];
    for (let x = 0, p = 129024 - ((63 * size) >> 1); x < W; x++, p += size) {
      const i = p >> 12, f = (p >> 4) & 255, n = min(W - 1, i + 1);
      const a = f ? lay(one[i], one[n], f) : one[i], c = w ? lay(a, f ? lay(two[i], two[n], f) : two[i], w) : a;
      display.setPixel(x, y, c & 1023, (c >> 10) & 1023, c >>> 20);
    }
  }
}
