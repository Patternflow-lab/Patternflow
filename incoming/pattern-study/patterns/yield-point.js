// ===== Patternflow pattern =====
// Title:   Yield Point
// Family:  yield
// Idea:    A slab carries a steady load and holds. Nothing on the panel moves but the light, which gets stronger and stronger. Then one small spot gives way. What it carried is thrown on everything round it, and the whole panel is drawn anew in one frame. Ahead of the spot and behind it the slab is pulled, and that is one color. On both sides it is pressed, and that is the other. The next spot often gives the other way round. It is white hot at the spot and deep farther out. Where nothing changed it is black. All of these wedges come to a point in the spot that gave. Up to three more give way in a line from it, a step apart, and then the slab holds again
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 787, sheet 789. J. D. Eshelby worked out what a spot that changes its shape does to the solid round it (1957). Glass and foam under load give way one such spot at a time, and each can set off the next. Kept here are the angle and how it falls off with the distance. From memory
// Round:   789
// ===============================
// @matrix 64x128
// @knobs Share=-1..1, Unbend=0..2, Arms=0..1, Turn=0.06..1
// Buttons: K3 tap makes the next spot give way in the frame it is pressed
//
// Knob 1: how many spots share the load. It opens in the middle, at 0, where the last few still show. To the left the older ones fade and then the followers, until the last strong one is alone and four wide wedges hold the whole panel. To the right all twelve carry the same, each in longer and thinner blades, until the panel is cut into slanted shards
// Knob 2: how far the wedges are unbent. It opens all the way to the right, at 2, where they are straight. To the left they bend on their way out, more with every doubling of the distance, and the small spots fade, until the last strong one rolls over the whole panel like a single wave
// Knob 3: how many wedges a spot throws out. All the way to the left, where it opens, there is a pair of each color. To the right each wedge splits, and there are four of each in the middle and six at the end. Those across the grain go dark on the way and the small spots grow as bright as the large ones, until bundles of thin rays stand on black
// Knob 4: how the grain lies, and whether a spot pulls along it or slides along it. It opens at 0.06, all the way to the left, where the grain runs steeply down to the right and every wedge is a single color. To the right the grain stands up, is upright two fifths of the way and leans over to the other side, and a cut opens along the middle of the wedges, until each is a long blade with blue on one side of a thin black line and lime on the other
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait. The spots keep their places, and what they do to the slab is worked out anew in the frame a knob moves.
const W = 64, H = 128, ALL = W * H, SLIPS = 12; // the panel, and how many slips it remembers
const PULLED = [[0, 0, 0], [0, 4, 64], [0, 44, 232], [84, 164, 255], [230, 242, 255]];
const PRESSED = [[0, 0, 0], [0, 26, 6], [70, 138, 0], [206, 238, 30], [252, 255, 222]]; // from nothing to the most, five stops each
const LOW = [-256, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const wave = (sin, a) => { const j = (a & 65535) >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (a & 63)) >> 6); }; // 16384 to one, 65536 to a turn
const power = (e) => { // two to the power e, 4096 to one either way
  const i = e >> 12, f = e & 4095, m = 4096 + ((f * (2840 + ((f * (921 + ((f * 335) >> 12))) >> 12))) >> 12);
  return i >= 0 ? m << i : m >> -i;
};

export function setup(params) {
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: new Int32Array(1025), ink: new Uint8Array(2 * 1024 * 3), kernel: new Int16Array(16384), over: new Int32Array(1024), arm: new Int32Array(1027), pw: new Int32Array(1024), cw: new Int32Array(1024), sw: new Int32Array(1024), sum: new Int16Array(ALL), x: new Int32Array(SLIPS), y: new Int32Array(SLIPS), a: new Int32Array(SLIPS), after: new Int32Array(SLIPS), first: new Int32Array(SLIPS), dice: 0, count: 0, part: 0, wait: 900, more: 0, way: 1, on: 1, hit: 0, load: 1400, stale: 1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  [PULLED, PRESSED].forEach((list, side) => {
    for (let i = 0; i < 1024; i++) { const u = min(1023, div(i * i * 1127, i * i + 106850)), j = u >> 8; for (let z = 0; z < 3; z++) s.ink[(side * 1024 + i) * 3 + z] = list[j][z] + (((list[j + 1][z] - list[j][z]) * (u & 255)) >> 8); }
  });
  for (let i = 0; i < 1024; i++) s.over[i] = div(16777216, 16384 + i * 16); // one over
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0; i < SLIPS; i++) slip(s, !(i % 3));
}
function slip(s, big) { // a first slip comes at the one of six places farthest from the last few, and the ones it sets off run on from it, a stride each
  const h = (s.dice = mix(s.dice, 7 + s.count++)), g = mix(h, 9);
  let best = -1, bx = 0, by = 0;
  if (big) {
    for (let i = 0; i < 6; i++) {
      const g = mix(h, i + 1), x = 5 + ((g & 4095) * 55 >> 12), y = 8 + ((g >>> 20) * 113 >> 12);
      let near = 1 << 20;
      for (let j = 0; j < 6; j++) near = min(near, (x - s.x[j]) ** 2 + ((y - s.y[j]) ** 2 >> 1));
      if (near > best) best = near, bx = x, by = y;
    }
    s.on = by < 64 ? 1 : -1;
    if (g >>> 30) s.way = -s.way;
  } else {
    const far = 22 + (g & 15);
    by = clip(s.y[0] + s.on * far, 3, 124), bx = s.x[0] + s.on * (far >> 1) + ((g >>> 8) % 9) - 4;
    if (bx < 2 || bx > 61) bx = clip(s.x[0] - s.on * 14, 4, 59);
  }
  for (let i = SLIPS - 1; i; i--) s.x[i] = s.x[i - 1], s.y[i] = s.y[i - 1], s.a[i] = s.a[i - 1], s.after[i] = s.after[i - 1] + (big ? 1 : 0), s.first[i] = s.first[i - 1];
  s.x[0] = bx, s.y[0] = by, s.after[0] = 0, s.first[0] = big ? 1 : 0, s.a[0] = (big ? 400 + (g & 127) : 120 + (g & 63)) * s.way;
  s.stale = 1;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (v !== s.k[i]) s.k[i] = v, s.stale = 1;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.load += ms, s.wait -= ms;
  if (input && input.btnPressed && input.btnPressed[2]) s.wait = 0, s.more = 0;
  if (s.wait <= 0) {
    const first = !s.more;
    slip(s, first);
    if (first) s.more = s.load < 900 ? 1 : 1 + (s.dice & 3), s.hit = s.load < 900 ? 0 : 320, s.load = 0; // the longer it held, the harder it gives. Pressed again too soon it does neither, so it can not be made to flash
    s.wait = --s.more ? 110 + ((s.dice >>> 8) & 63) : 1000 + ((s.dice >>> 8) % 1700);
  }
}
const turned = (k) => ((512 - k[1]) * (2048 + k[1])) >> 11; // how far the second knob has bent the wedges, 512 at most
function force(s, i) { // how hard one of the slips still pulls and presses, by how the load is shared
  const c = s.k[0], back = ((256 + c) * (512 - c)) >> 9, keep = c < 0 ? (108 * back) >> 8 : 108 + ((c * 132) >> 8);
  let f = (s.a[i] * (s.first[i] ? 256 - ((c * (c < 0 ? 80 : 190)) >> 8) : min(256, back))) >> 8;
  for (let n = s.after[i]; n; n--) f = (f * keep) >> 8;
  const weak = (max((s.k[2] * 60) >> 8, (turned(s.k) * 220) >> 9, (s.k[3] * 30) >> 8) * (256 - ((max(0, c) * 190) >> 8))) >> 8; // the more wedges and the more they bend and lean, the less the weak ones count, or there would be nothing but splinters. Where all of them share the load they are all weak, and then it takes less off
  f -= clip(f, -weak, weak);
  f = clip(f + ((f * ((s.k[2] * s.k[2] * max(0, 256 - max(0, c) * 2)) >> 16)) >> 7), -527, 527); // and the more wedges, the closer the weak ones come to the strong, unless they are even already
  return f > -6 && f < 6 ? 0 : f; // and what is left of the oldest can not be seen
}
function spread(s) { // what one slip does to the places round it, as far as any of them has to reach
  const { kernel, sin, k, over, arm, pw, cw, sw } = s;
  const bent = turned(k), tilt = k[3] - 15, late = (k[2] * k[2]) >> 8, e = 3246 - ((bent * 2100) >> 9) + min(3072, late * 10 + div(tilt * 2800, 241) + max(0, k[0]) * 12), wide = power(-e), long = power(e); // half the log of how much farther it reaches along the grain than across
  const th = 11300 + div(tilt * (12800 - late * 18), 241), c = wave(sin, th + 16384), q = wave(sin, th); // the thinner the rays, the less they turn, or they would sweep over an LED too often
  const uc = (c * wide) >> 12, uq = (q * wide) >> 12, vc = (c * long) >> 12, vq = (q * long) >> 12;
  const fall = max(530, 1300 - div(tilt * 600, 241) - k[2] * 3 + min(0, k[0])) + max(0, k[0]) * 4, pivot = 69000 + ((max(tilt * 80, k[2] * 170, bent * 50) * (512 - max(0, k[0]))) >> 9), wound = div(bent * (512 - k[2] - div(k[2] * tilt, 350)), 512); // half the power it falls off with, 4096 to one, how far out it is one, and how much it winds, which is less where many leaning rays would sweep over an LED too often. With several knobs up only the largest of them counts, or the panel would go white, or dark when it stops falling off
  const blunt = max(wide, long) >> 4, core = 60 + ((blunt * blunt * 60) >> 16);
  const arms = k[2] * 2, part = arms & 255, two = arms < 256 ? 256 - part : 0, four = arms < 256 ? part : arms < 512 ? 256 - part : 0, six = arms < 256 ? 0 : arms < 512 ? part : 256;
  for (let i = 0; i < 1027; i++) { // from the cosine of twice the angle, that of four times and six times
    const t = clip((i - 513) * 8, -4096, 4096), t2 = (t * t) >> 12;
    const w = 4096 - (((4096 - t) * late) >> 9); // what lies across the grain goes dark
    arm[i] = (((t * two + (t2 * 2 - 4096) * four + ((t * (t2 * 4 - 12288)) >> 12) * six) >> 8) * ((w * w) >> 12)) >> 12;
  }
  for (let i = 160; i < 800; i++) { // 32 to a doubling of the square of the distance, as far as it goes on the panel
    const g = (((i - 256) * 300 * wound) >> 9) + div(tilt * (16384 - k[2] * 32), 241); // how much each color is pushed over into the next, less where there are more wedges to push
    pw[i] = min(32767, power(((pivot - i * 128) * fall) >> 12)), cw[i] = wave(sin, g + 16384) >> 4, sw[i] = wave(sin, g) >> 4;
  }
  let rows = 0, from = 63;
  for (let i = 0; i < SLIPS; i++) if (force(s, i)) rows = max(rows, s.y[i], H - s.y[i]), from = min(from, s.x[i], 64 - s.x[i]);
  for (let y = 0; y < rows; y++) {
    let u = (y * 2 + 1) * uq + (from * 2 - 127) * uc, v = (y * 2 + 1) * vc - (from * 2 - 127) * vq;
    for (let x = from, o = y * 128 + from; x < 128 - from; x++, o++, u += uc * 2, v -= vq * 2) {
      const f = u >> 12, g = v >> 12, a = f * f, b = g * g, r = a + b + core, z = 31 - Math.clz32(r), m = (r << (24 - z)) - 16777216, i = z * 32 + (m >> 19); // eight to an LED
      const d = z < 16 ? ((a - b) * cw[i] - f * g * 2 * sw[i]) >> (z - 4) : (((a - b) >> 4) * cw[i] - ((f * g) >> 3) * sw[i]) >> (z - 8); // the wedges, wound as far as they are at this distance
      kernel[o] = (arm[513 + ((d * over[m >> 14]) >> 15)] * pw[i]) >> 12;
    }
  }
}
function gather(s) { // lays the slips over one another
  const { sum, kernel, x, y } = s, row = new Int32Array(W), a = s.a.map((_, i) => force(s, i));
  for (let j = 0, o = 0; j < H; j++) {
    row.fill(0);
    for (let i = 0; i < SLIPS; i++) {
      const f = a[i], d = j - y[i];
      if (!f) continue;
      if (d >= 0) for (let n = 0, p = d * 128 + 64 - x[i]; n < W; n++, p++) row[n] += f * kernel[p];
      else for (let n = 0, p = (-1 - d) * 128 + 63 + x[i]; n < W; n++, p--) row[n] += f * kernel[p];
    }
    for (let n = 0; n < W; n++) sum[o++] = clip(row[n] >> 10, -32767, 32767);
  }
}
export function draw(display, params) {
  const s = params.st, { sum, ink } = s;
  if (s.stale) spread(s), gather(s);
  s.stale = 0;
  const gain = 280 + ((min(s.load, 3000) * 100) >> 11) + (max(0, s.hit - s.load) >> 1); // bright for a third of a second when it gives, and then more and more light until the next
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const v = (sum[o] * gain) >> 11, i = v < 0 ? (1024 + min(1023, -v)) * 3 : min(1023, v) * 3;
    display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]);
  }
}
