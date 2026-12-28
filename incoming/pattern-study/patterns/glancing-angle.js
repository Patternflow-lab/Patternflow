// ===== Patternflow pattern =====
// Title:   Glancing Angle
// Family:  glancing
// Idea:    Two lamps out of sight below throw grains of light at a surface that hangs from the top, and they come in so low that whatever already stands out keeps what is behind it in the dark. So it does not grow as a sheet. It grows as fine leaning blades with black between them, and each time the other lamp takes over, from a slope of its own, the blades bend and go on the other way. The lamp that is on lifts the blades that were laid by it, all the way up the panel, and the others fall back
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 758, sheet 760; glancing angle deposition, the way thin films of slanted and zigzag columns are grown, for the blades (from memory)
// Round:   760
// ===============================
// @matrix 64x128
// @knobs Lamps=-1..1, Graze=0..4, Soak=-1..1, Tint=0..1
// Buttons: K1 tap changes the lamps over now, and the bend it makes stays in the picture
//
// Knob 1: which lamp is on for longer, and the one it is turned to comes on at once. All the way down only the first is ever on and every blade leans one way, all the way up only the second. It opens with the two in turn
// Knob 2: how low the grains come in. All the way down they come up steeply and hang as a heavy mass with its light at the lower edge, and all the way up they skim across and leave long blades with wide dark between
// Knob 3: how far the light soaks into a blade from the edge that faces the lamps. All the way down only the edge is lit, and all the way up the blade is lit through
// Knob 4: the two lights. Bone and violet by both, ice and ultramarine, mint and ice, gold and sand, rose and violet
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, U = 128, R = 256, N = 8192; // the grains are half an LED across, so an LED holds four of them
const OPEN = 14, DEEP = 112, FLY = 16, FAST = 150, SWEEP = 11, EDGE = 230, DIM = 120;
const STOP = [0, 70, 150, 212, 255];
const LIGHT = [ // for each tint, what those five are by the first lamp and by the second
  0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238, 0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238,
  0, 0, 0, 4, 30, 54, 20, 112, 168, 130, 208, 236, 240, 252, 255, 0, 0, 0, 8, 12, 104, 34, 66, 238, 112, 172, 255, 232, 244, 255,
  0, 0, 0, 0, 44, 46, 0, 150, 116, 110, 240, 190, 236, 255, 240, 0, 0, 0, 4, 30, 54, 20, 112, 168, 130, 208, 236, 240, 252, 255,
  0, 0, 0, 70, 44, 0, 206, 150, 10, 255, 206, 84, 255, 248, 214, 0, 0, 0, 62, 26, 18, 168, 112, 72, 240, 214, 172, 255, 250, 238,
  0, 0, 0, 70, 0, 60, 200, 16, 132, 250, 112, 176, 255, 232, 240, 0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238,
];
const GRAZE = [200, 300, 640, 1900, 4600]; // how far across a grain comes for every one it comes up, 256 for the same
const LEAN = [-256, 256, -64]; // three turns come in at three slopes, so that a heavy mass has long blades after it
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const has = (s, x, y) => (s.bits[((y & 255) << 2) | ((x >> 5) & 3)] >>> (x & 31)) & 1; // whether there is a grain
const led = (x, y) => (((y >> 1) & 127) << 6) | ((x >> 1) & 63);
export function setup(params) {
  // hue is 0 where the first lamp laid the grains and 255 where the second did. heat is 255 as one lands
  const s = params.st = { bits: new Uint32Array(R * 4), hue: new Uint8Array(N), heat: new Uint8Array(N), ink: new Uint8Array(1536), row: new Uint8Array(U * 2), sum: new Int32Array(W), on: new Int32Array(H), fly: new Int32Array(FLY * 5), k: new Int32Array(4), first: 1, lit: -1, dice: 0, us: 0, top: R, goal: R * 256, side: 0, turn: 0, lean: 0, soon: 0, since: 0, rush: 0, owe: 0, cool: 0, next: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.side = draw16(s) & 1, s.turn = draw16(s) % 3;
  for (let i = 0; i < 4; i++) s.bits[i] = 0xFFFFFFFF;
}
function leg(s, by) { // the other lamp takes over, for as long as K1 gives it. By hand it always does, and by itself not where K1 gives it next to nothing
  const r = draw16(s) & 1023, long = (side) => ((4200 + r * 4) * (256 + (side ? s.k[0] : -s.k[0]))) >> 8;
  if (by || long(s.side ^ 1) > 600) s.side ^= 1, s.since = 0;
  s.turn = (s.turn + 1) % 3, s.lean = LEAN[s.turn] + (r >> 3) - 64, s.soon = Math.max(1800, long(s.side));
}
function land(s, x, y, a) {
  let sum = a * 510, n = 2;
  for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (has(s, x + u, y + v)) sum += s.hue[led(x + u, y + v)], n++;
  s.bits[((y & 255) << 2) | ((x >> 5) & 3)] |= 1 << (x & 31);
  s.hue[led(x, y)] = div(sum, n), s.heat[led(x, y)] = 255;
  while (y > s.top) { // the place after next is cleared for it
    s.top++;
    const c = ((s.top + 6) & 255) << 2;
    for (let i = 0; i < 4; i++) s.bits[c + i] = 0;
    if (s.top & 1) for (let i = 0, z = led(0, s.top + 6); i < W; i++) s.heat[z + i] = 0, s.hue[z + i] = a * 255;
  }
}
function drop(s) { // one grain, from below the lowest point in a straight line to the first thing in its way
  const a = s.side, k = clip(s.k[1] + s.lean, 0, 1024), g = Math.min(3, k >> 8);
  const slope = ((GRAZE[g] + (((GRAZE[g + 1] - GRAZE[g]) * (k - g * 256)) >> 8)) * (240 + (draw16(s) & 31))) >> 8;
  const dx = slope > 256 ? 256 : slope, dy = slope > 256 ? div(65536, slope) : 256;
  let x = draw16(s) & 32767, y = (s.top + 2) * 256, cx = x >> 8, cy = s.top + 2;
  for (;;) {
    x = (a ? x + dx : x - dx) & 32767, y -= dy;
    if ((y >> 8) < s.top - DEEP || has(s, x >> 8, y >> 8)) break;
    cx = x >> 8, cy = y >> 8;
  }
  for (let h = 0; h < 4; h++) { // it settles into the corner with the most round it
    let best = -1, bx = cx, by = cy;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      if (has(s, cx + i, cy + j)) continue;
      let c = !i && !j ? 1 : 0;
      for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (has(s, cx + i + u, cy + j + v)) c += 2;
      if (c > best) best = c, bx = cx + i, by = cy + j;
    }
    if (bx === cx && by === cy) break;
    cx = bx, cy = by;
  }
  const f = s.next * 5;
  if (s.first || s.fly[f + 4] || (s.dice >>> 29)) { land(s, cx, cy, a); return; }
  s.fly[f] = cx & 127, s.fly[f + 1] = cy * 256 + 128, s.fly[f + 2] = dy, s.fly[f + 3] = a, s.fly[f + 4] = 300 + (draw16(s) & 127), s.next = (s.next + 1) % FLY; // a few are seen coming
}
function step(s, d) { // d thousandths of a second
  const { heat, fly, on } = s;
  if ((s.soon -= d) < 0) leg(s, 0);
  s.goal += div(d * (s.rush > 0 ? 3400 : 2600), 1000), s.rush = Math.max(0, s.rush - d); // the lowest point is let down five LEDs a second, and as many grains are thrown as that takes
  s.owe += d * clip(1200 + (s.goal - s.top * 256) * 2, 0, 6400);
  for (let n = 0; s.owe > 1000 && n < 200; n++) s.owe -= 1000, drop(s);
  s.owe = Math.min(1000, s.owe);
  s.cool += d * 260;
  const c = div(s.cool, 1000);
  s.cool -= c * 1000;
  for (let y = 0; y < DEEP + 8; y += 2) for (let i = led(0, s.top + 4 - y), e = i + W; i < e; i++) heat[i] = Math.max(0, heat[i] - c);
  for (let f = 0; f < FLY * 5; f += 5) if (fly[f + 4] && (fly[f + 4] -= d) <= 0) fly[f + 4] = 0, land(s, fly[f], fly[f + 1] >> 8, fly[f + 3]);
  s.since = Math.min(4000, s.since + d); // the light of the lamp that is on goes up the panel, and the other one's falls back behind it
  const to = s.side << 14;
  for (let i = 0; i < H && i * SWEEP <= s.since; i++) on[i] += div((to - on[i]) * d, 420);
  if (s.top > 1048576) { s.top -= 524288, s.goal -= 134217728; for (let f = 0; f < FLY * 5; f += 5) fly[f + 1] -= 134217728; }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], first = s.first;
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
    if (first || i > 1 || Math.abs(d) < 7) continue;
    s.rush = 900; // it grows faster while K1 or K2 is turned, and the lamp that K1 is turned to comes on, so that the turn is soon seen
    if (!i && s.side !== (d > 0 ? 1 : 0)) leg(s, 1);
  }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000);
  s.us -= d * 1000;
  if (first) { for (let i = 0; i < 250; i++) step(s, 100); s.first = 0, s.soon = 500, s.rush = 1500; }
  if (input && input.btnPressed && input.btnPressed[0]) leg(s, 1), s.rush = 1200;
  step(s, d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 30 + i] * (256 - f) + LIGHT[l * 30 + 30 + i] * f) >> 8;
  for (let p = 0; p < 2; p++) for (let i = 0, j = 0; i < 256; i++) {
    while (j < 3 && i > STOP[j + 1]) j++;
    const h = div((i - STOP[j]) * 256, STOP[j + 1] - STOP[j]);
    for (let z = 0; z < 3; z++) s.ink[(p * 256 + i) * 3 + z] = (one(p * 15 + j * 3 + z) * (256 - h) + one(p * 15 + j * 3 + 3 + z) * h) >> 8;
  }
}
function mend(s, w, yy) { // before the light goes in, a gap of a grain, or of two along, is closed, and a grain that hangs on by itself is left out
  const r = (yy & 255) << 2, b = s.bits[r | w], up = s.bits[(((yy + 1) & 255) << 2) | w], down = s.bits[(((yy - 1) & 255) << 2) | w];
  const left = (b << 1) | (s.bits[r | ((w + 3) & 3)] >>> 31), right = (b >>> 1) | (s.bits[r | ((w + 1) & 3)] << 31);
  const more = (b << 2) | (s.bits[r | ((w + 3) & 3)] >>> 30), last = (b >>> 2) | (s.bits[r | ((w + 1) & 3)] << 30);
  return (b & (((left | right) & (up | down)) | (left & right))) | (left & (right | last)) | (more & right) | (up & down);
}
export function draw(display, params) {
  const s = params.st, { heat, hue, ink, row, fly, sum } = s, k = s.k[2];
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const skin = 243 + ((k * (k < 0 ? 75 : 8)) >> 8), body = 20 + ((k * (k < 0 ? 20 : 6)) >> 8), base = (s.goal >> 9) + OPEN;
  row.fill(EDGE);
  for (let d = 0, a = 0; d < H; d++) { // from the bottom up, the way the light goes in
    const far = 256 - ((d * 92) >> 7), on = s.on[d] >> 6, y = H - 1 - d;
    sum.fill(0);
    for (let yy = (base - d) * 2 + 1, e = yy - 2; yy > e; yy--, a ^= U) {
      const b = a ^ U, gone = yy > s.top + 5;
      for (let x = 0, m = 0; x < U; x++, m >>>= 1) {
        if (!(x & 31)) m = gone ? 0 : mend(s, x >> 5, yy);
        if (!(m & 1)) { row[b + x] = row[a + x] + ((EDGE + 3 - row[a + x]) >> 2); continue; } // in the open it comes back a quarter at a time, so that a small hole stays dim
        const l = (row[a + x] * 2 + row[a + ((x + 1) & 127)] + row[a + ((x + 127) & 127)]) >> 2;
        row[b + x] = (l * skin) >> 8, sum[x >> 1] += Math.min(255, body + ((l * l) >> 9) + ((l * 148) >> 8)) + 1024;
      }
    }
    for (let x = 0; x < W; x++) {
      if (!sum[x]) { display.setPixel(x, y, 0, 0, 0); continue; }
      const z = (((base - d) & 127) << 6) | x, m = hue[z], n = 255 - m, lamp = DIM + (((256 - DIM) * (m * on + n * (256 - on))) >> 16);
      const v = Math.min(255, Math.max((heat[z] * (sum[x] >> 10)) >> 2, ((((sum[x] & 1023) * far * 21) >> 14) * lamp) >> 8)), i = v * 3, o = 768 + i;
      display.setPixel(x, y, (ink[i] * n + ink[o] * m) >> 8, (ink[i + 1] * n + ink[o + 1] * m) >> 8, (ink[i + 2] * n + ink[o + 2] * m) >> 8);
    }
  }
  for (let f = 0; f < FLY * 5; f += 5) if (fly[f + 4]) for (let q = 0; q < 14; q++) { // the grains on their way in
    const n = div((fly[f + 4] + q * 7) * FAST, 1000), a = fly[f + 3], y = H - 1 - base + ((fly[f + 1] + n * 2 * fly[f + 2]) >> 9);
    if (y < 0 || y >= H) continue;
    const i = (a * 256 + 170 - q * 12) * 3;
    display.setPixel(((fly[f] >> 1) + (a ? -n : n)) & 63, y, ink[i], ink[i + 1], ink[i + 2]);
  }
}
