// ===== Patternflow pattern =====
// Title:   Eigentone
// Family:  eigentone
// Idea:    Walls cut the panel into rooms, and somebody knocks. Every room near the knock sounds at a pitch of its own, set by nothing but its size, so a small one swings four or five times while a large one swings once. Half a room presses while the other half draws, one half is orange and the other ice, and at each swing they change over. Between them runs a line where the room makes no sound at all, and that line is the brightest thing on the panel. It turns and bends as the three pitches of its room drift apart. All the rooms start together in the frame of the knock, are out of step within the second, and the small ones die away first. After a few knocks the walls stand somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 791, sheet 793. Rayleigh worked out how a box of air sounds in The Theory of Sound (1877-78): a wall can not be moved, so the pressure is greatest there, and the pitches go by one over the length of the sides. Builders of studios call such a pitch an eigentone. From memory. Here a room has three of them, one across it, one along it and one both ways, and time is slowed several hundred times
// Round:   793
// ===============================
// @matrix 64x128
// @knobs Fill=-1..1, Waves=0..4, Lie=-1..1, Walls=-1..1
// Buttons: K4 tap puts the walls somewhere else and knocks on all of them at once
//
// Knob 1: how far the light fills a room. It opens at 0, where the faces are deep and the silent line stands bright between them. To the left the faces go dark, until there is nothing on the panel but a thin bright line across every room. To the right the faces come up to full light and the line goes out, until it is the only black left.
// Knob 2: how many waves a room holds. It opens at 2, with one silent line to a room. At the left end the whole room presses at once and then draws at once, a flat block of one colour. At the right end two or three lines go each way and make a lattice.
// Knob 3: how the rooms lie. It opens at 0, some upright and some on their side. At the left end they all stand, from the top of the panel to the bottom, and the silent lines lie torn across them. At the right end they all lie across it, and the lines stand.
// Knob 4: how many walls there are. It opens at 0.06 with two to six rooms, one of them most often far larger than the rest. At the left end there are none and the whole panel is one room, and at the right end there are about ten.
//
// Everything after this line is whole numbers, and firmware does the same sums. Nothing is carried from one frame to the next but the last six knocks. Every frame puts up the walls again from the knobs, asks of every room how long ago each knock was, and so how far round its swing is.
const W = 64, H = 128, HITS = 6, MOST = 40; // the panel, how many knocks are still heard, and the most rooms
const FACE = 150; // light on the loudest part of a face at the opening, 256 to all of it
const PITCH = 400; // how fast a room one LED wide would swing, 65536 to a turn and 1024 to a second
const { max, min, abs, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }; // v is never more than 1073741824
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const INK = [[[0, 0, 0], [120, 30, 0], [255, 100, 0], [255, 190, 90], [255, 248, 225]], [[0, 0, 0], [44, 56, 72], [130, 160, 190], [214, 236, 250], [255, 255, 255]]]; // pressing and drawing, from silent to loud

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), wave: new Int32Array(1025), two: new Int32Array(256), ink: [0, 1].map(() => new Uint32Array(513)), tone: new Int32Array(1025), line: new Int32Array(128), faint: new Int32Array(65),
    hit: Array.from({ length: HITS }, () => ({ x: 0, y: 0, age: 0, reach: 1, hard: 0 })), room: Array.from({ length: MOST }, () => ({ x: 0, y: 0, w: 1, h: 1 })), rooms: 0, cx: new Int32Array(W),
    seed: Math.floor(Math.random() * 4294967296) >>> 0, count: 0, left: 0, next: 0, since: 0, part: 0, toned: 999,
  };
  for (let i = 0; i <= 1024; i++) {
    const z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    s.wave[i] = i & 512 ? -h : h; // a sine, 16384 to one
  }
  for (let i = 0; i < 256; i++) { const x = i << 6; s.two[i] = 16384 + ((x * (11356 + ((x * (3936 + ((x * (909 + ((x * 183) >> 14))) >> 14))) >> 14))) >> 14); } // two to the power of i in 256, 16384 to one
  for (let side = 0; side < 2; side++) for (let i = 0; i <= 512; i++) for (let z = 0, j = min(3, i >> 7); z < 3; z++) s.ink[side][i] |= (INK[side][j][z] + (((INK[side][j + 1][z] - INK[side][j][z]) * (i - j * 128)) >> 7)) << (8 * z);
  for (let i = 0; i < 128; i++) s.line[i] = i < 13 ? 512 : power(s.two, -(((i - 13) * 246) >> 4)) >> 5; // sixteen to an LED: how bright it is beside a silent line
  for (let i = 0; i <= 64; i++) { const a = root(i << 22), b = root(a << 14), c = root(b << 14); s.faint[i] = div(((b * c) >> 14) * min(12, max(0, i - 2)), 12); } // light for a room that has nearly died away, 16384 to one
  move(s);
}

const power = (two, v) => { const e = v >> 8; return e >= 0 ? two[v & 255] << e : e > -15 ? two[v & 255] >> -e : 0; }; // v is 256 to one, what comes out 16384 to one

function knock(s, all) {
  for (let i = HITS - 1; i; i--) Object.assign(s.hit[i], s.hit[i - 1]);
  const a = mix(s.seed, 1000 + s.count), b = mix(a, 7), q = s.hit[0];
  s.count++, q.x = all ? ((a & 7) * (a & 32 ? 1 : -1)) & 63 : a & 63, q.y = all ? (((a >>> 6) & 15) * (a & 64 ? 1 : -1)) & 127 : (a >>> 6) & 127, q.age = 0, q.reach = all ? 400 : 26 + ((a >>> 13) & 31), q.hard = all ? 256 : 200 + ((a >>> 18) & 63);
  s.next = 1024 + (b & 2047) - ((b & 2047) >> 4);
}
function move(s) { // other walls, and a knock that is heard in every room
  for (const q of s.hit) q.hard = 0;
  s.seed = mix(s.seed, 77), s.left = 3 + (s.seed & 255) % 3, s.since = 0, s.count = 0;
  knock(s, true);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625, s.since += t, s.next -= t;
  for (const q of s.hit) q.age = min(20000, q.age + t);
  if (input && input.btnPressed && input.btnPressed[3] && s.since > 410) move(s); // pressed again sooner it does nothing, so it can not be made to flash
  else if (s.next < 0) { if (s.left > 0) s.left--, knock(s, false); else move(s); }
}

function wall(s, rule, x, y, w, h, id) { // cuts a room in two, and those again, until they are small enough
  const q = mix(s.seed, id), a = q & 255, b = (q >>> 8) & 255, c = q >>> 24;
  const flat = (520 * rule.lie - (a - 128) * 512) >> 8, across = flat <= 256 && (flat < -256 || w << 14 > h * power(s.two, flat)), side = across ? w : h; // it is cut across its longer side, unless the knob and its own lot say otherwise
  if (id >= 128 || side < 20 || w * h * (70 + ((b * b * 460) >> 16)) * 64 < rule.area) {
    if (s.rooms < MOST) { const r = s.room[s.rooms++]; r.x = x, r.y = y, r.w = w, r.h = h; }
    return;
  }
  const off = 556 + ((655 * c) >> 8); // how far from the middle, 4096 to a side
  const cut = clip((side * (2048 + ((q >>> 16) & 1 ? off : -off)) + 2048) >> 12, 10, side - 10);
  if (across) wall(s, rule, x, y, cut, h, id * 2), wall(s, rule, x + cut, y, w - cut, h, id * 2 + 1);
  else wall(s, rule, x, y, w, cut, id * 2), wall(s, rule, x, y + cut, w, h - cut, id * 2 + 1);
}

export function draw(display, params) {
  const s = params.st, { k, wave, two, tone, line, faint, cx } = s;
  const sine = (a) => { a &= 65535; const i = a >> 6; return wave[i] + (((wave[i + 1] - wave[i]) * (a & 63)) >> 6); };
  const waves = k[1] < 512 ? k[1] >> 1 : 256 + (((k[1] - 512) * 3) >> 2), thread = (min(256, 256 - k[0]) * min(256, waves * 2)) >> 8;
  if (s.toned !== k[0]) {
    s.toned = k[0];
    const deep = (FACE * min(256, 256 + k[0])) >> 8, full = max(0, k[0]);
    for (let i = 0; i <= 1024; i++) { const l = (i * deep) >> 9; tone[i] = l + ((((root(i << 8) * 7) >> 3) - l) * full >> 8); } // how much light for how loud, 512 for all of it
  }
  const lean = (k[2] * 190) >> 8; // how much more is heard of the pitch across a room than of the one along it
  const v4 = k[3], much = v4 < 0 ? 660 + ((v4 * 660) >> 8) : 660 + ((v4 * 340) >> 8);
  s.rooms = 0;
  wall(s, { lie: k[2], area: power(two, 3478 - much) }, 0, 0, W, H, 1);
  for (let n = 0; n < s.rooms; n++) {
    const r = s.room[n], { x, y, w, h } = r;
    const both = div((w * h) << 8, root((w * w + h * h) << 8)); // sixteen times the length that goes with the third pitch
    const mx = min(waves, div(w << 8, 11)), my = min(waves, div(h << 8, 11)); // half waves in it one way and the other. No two silent lines are nearer than eleven LEDs
    let A = 0, B = 0, C = 0, alive = 0;
    for (const q of s.hit) {
      const dx = max(0, abs(2 * (q.x - x) - w) - w), dy = max(0, abs(2 * (q.y - y) - h) - h), far = div((dx * dx + dy * dy) * 92, q.reach * q.reach);
      if (!q.hard || far > 1500) continue;
      const g = (q.hard * power(two, -far)) >> 8, u = sine(16384 + div(clip(q.x - x, 0, w) * mx << 7, w)), v = sine(16384 + div(clip(q.y - y, 0, h) * my << 7, h)), z = (((u * v) >> 14) * 90) >> 8;
      const m = div(g * 4506, max(9830, abs(u) + abs(v) + abs(z)));
      const rings = (p) => (sine(16384 + p) * power(two, -((p * 103) >> 16))) >> 14; // how far round it is, and how much has died away
      A += (((u * m) >> 12) * rings(div(PITCH * q.age, w))) >> 14, B += (((v * m) >> 12) * rings(div(PITCH * q.age, h))) >> 14, C += (((z * m) >> 12) * rings(div(PITCH * 16 * q.age, both))) >> 14;
      alive += (g * power(two, -((div(PITCH * q.age, max(w, h)) * 103) >> 16))) >> 14;
    }
    A = clip((A * (256 + lean)) >> 8, -24576, 24576), B = clip((B * (256 - lean)) >> 8, -24576, 24576), C = clip(C, -12288, 12288);
    let fine = 0; // three pitches that go through nothing at once leave the room dark, but not its silent line. So that one is looked for up to 32 times finer
    while (fine < 5 && max(abs(A), abs(B), abs(C)) << fine < 8192) fine++;
    const ax = div(((A * mx) >> 8) * (4 << fine), w), ay = div(((B * my) >> 8) * (4 << fine), h), az = (div(((abs(C) * mx) >> 8) * (4 << fine), w) + div(((abs(C) * my) >> 8) * (4 << fine), h)) >> 1;
    const steep = max(1, (max(root(ax * ax + ay * ay), az) * 201) >> 6), near = div(262144, steep); // how fast it gets louder away from the silent line, and so how many LEDs off that is
    const weak = (faint[min(64, (2 * max(abs(A), abs(B)) + alive) >> 10)] * thread) >> 8;
    for (let i = 0; i < w; i++) cx[i] = sine(16384 + div(((2 * i + 1) * mx) << 6, w));
    for (let j = 0; j < h; j++) {
      const cy = sine(16384 + div(((2 * j + 1) * my) << 6, h)), p = A + ((C * cy) >> 14), o = B * cy;
      for (let i = 0; i < w; i++) {
        const v = cx[i] * p + o, a = abs(v);
        let l = tone[min(1024, a >> 18)];
        if (thread) l = max(l, (line[min(127, (min(1024, a >> (18 - fine)) * near) >> 8)] * weak) >> 14);
        const c = s.ink[v < 0 ? 1 : 0][l];
        display.setPixel(x + i, y + j, c & 255, (c >> 8) & 255, c >> 16);
      }
    }
  }
}
