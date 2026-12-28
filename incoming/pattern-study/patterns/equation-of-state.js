// ===== Patternflow pattern =====
// Title:   Equation of State
// Family:  gaslaw
// Idea:    Every room on the panel holds the same amount of light, and light has weight. A room that is squeezed burns, a room that is let out goes nearly black, and where a room leans the light runs down to one side and a colder light rises to the other. The walls are pushed about by what is in the rooms, and now and then the tightest one bursts open and shoves all the rest
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 754, sheet 756; the ideal gas law for the walls and the barometric formula for the light in a leaning room (both from memory)
// Round:   756
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Rooms=0..4, Push=-1..1, Tint=0..1
// Buttons: K1 tap bursts the tightest room open
//
// Knob 1: how steeply the rooms lean. All the way down every room is one flat light, and all the way up the light is pressed into the edges and the rest is black
// Knob 2: how many rooms there are, from two to thirty-two. It opens at ten
// Knob 3: how hard the rooms push. All the way down they are all but the same size and hardly stir, and all the way up some are slits and some take most of the panel
// Knob 4: the two lights, heavy and cold. Ember and night blue, rose and sea green, gold and violet, lime and ink, and white alone
//
// Everything after setup() is whole numbers, and firmware does the same sums.
const W = 64, H = 128, CUTS = 32, NODES = 64;
const STOP = [-20480, -9011, -3686, 0, 3277, 6963, 11878]; // how dense, as a natural log, 4096 to one
const LIGHT = [ // the heavy light and the cold one, from next to nothing to its hottest
  0, 0, 0, 0, 0, 0, 10, 0, 2, 34, 4, 16, 160, 20, 20, 255, 116, 36, 255, 238, 204, 0, 0, 0, 0, 0, 8, 0, 4, 34, 2, 14, 84, 0, 46, 160, 14, 104, 220, 110, 190, 255,
  0, 0, 0, 0, 0, 0, 12, 0, 8, 44, 0, 36, 190, 10, 70, 255, 110, 90, 255, 240, 215, 0, 0, 0, 0, 4, 6, 0, 16, 26, 0, 40, 56, 0, 90, 104, 20, 170, 160, 150, 240, 210,
  0, 0, 0, 2, 0, 0, 14, 5, 0, 44, 20, 0, 170, 90, 0, 255, 190, 40, 255, 246, 204, 0, 0, 0, 3, 0, 10, 14, 0, 38, 36, 4, 90, 80, 20, 180, 140, 80, 250, 200, 180, 255,
  0, 0, 0, 0, 2, 0, 4, 12, 0, 16, 40, 0, 80, 150, 0, 190, 240, 40, 246, 255, 206, 0, 0, 0, 0, 0, 8, 0, 6, 30, 0, 18, 64, 0, 56, 130, 10, 120, 200, 120, 210, 255,
  0, 0, 0, 1, 1, 1, 8, 8, 9, 26, 26, 28, 110, 110, 114, 210, 208, 204, 255, 252, 244, 0, 0, 0, 0, 0, 0, 4, 4, 5, 14, 14, 16, 40, 40, 44, 90, 90, 96, 170, 170, 178,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], MANY = [1, 4, 9, 17, 31];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 16384 is one
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, dice: 0, wait: 1500, swap: 5200, gone: 0, sin: ints(1024), ln: ints(2049), grip: ints(1025), warm: ints(512), one: ints(1024), two: ints(1024), seed: ints(NODES), way: ints(CUTS), rank: ints(CUTS), at: ints(CUTS), go: ints(CUTS), shut: ints(CUTS), join: ints(CUTS), heat: ints(NODES), n: ints(NODES), push: ints(NODES), x0: ints(NODES), x1: ints(NODES), y0: ints(NODES), y1: ints(NODES), vx0: ints(NODES), vx1: ints(NODES), vy0: ints(NODES), vy1: ints(NODES), a: ints(NODES), b: ints(NODES), gx: ints(NODES), gy: ints(NODES), tx: ints(NODES), ty: ints(NODES), leaf: ints(CUTS), row: ints(W), r: ints(W), g: ints(W), bl: ints(W), part: ints(W) };
  for (let i = 0; i < 1024; i++) s.sin[i] = Math.floor(Math.sin(i * Math.PI / 512) * 16384 + 0.5);
  for (let i = 1; i <= 2048; i++) s.ln[i] = Math.floor(Math.log(i / 16) * 4096 + 0.5); // sixteen to an LED
  s.ln[0] = s.ln[1];
  for (let i = 1; i <= 1024; i++) { const u = i / 64; s.grip[i] = Math.floor(Math.log((Math.exp(u) - Math.exp(-u)) / (2 * u)) * 4096 + 0.5); } // what a lean of u takes off the middle of a room, so that it still holds the same
  for (let i = 0; i < 512; i++) s.warm[i] = Math.floor(Math.exp((i - 256) / 64) * 256 + 0.5);
  for (let i = 0; i < NODES; i++) s.seed[i] = Math.floor(Math.random() * 4294967296) >>> 16;
  s.dice = (s.seed[0] * 65536 + s.seed[1]) >>> 0;
  for (let i = 1; i < CUTS; i++) {
    const deep = 31 - Math.clz32(i), base = 1 << deep;
    let o = 0;
    for (let z = 0; z < deep; z++) if ((i - base) >> z & 1) o |= 1 << (deep - 1 - z);
    s.rank[base + (o ^ (s.seed[2 + deep] & (base - 1)))] = i; // which wall comes in when, spread over the panel
    s.at[i] = 524288, s.join[i] = 256;
  }
  aim(s, 1, W, H);
}
function aim(s, i, w, h) { // which way each wall runs, 1 for upright
  if (i >= CUTS) return;
  const up = w > h ? 1 : h > w ? 0 : s.seed[i] >> 9 & 1;
  s.way[i] = up;
  aim(s, i * 2, up ? w >> 1 : w, up ? h : h >> 1), aim(s, i * 2 + 1, up ? w >> 1 : w, up ? h : h >> 1);
}
const many = (s) => { const i = Math.min(3, s.k[1] >> 8); return MANY[i] * 256 + (MANY[i + 1] - MANY[i]) * (s.k[1] - i * 256); };
function cut(s, i, top) { // how far wall i is in, 256 for all the way
  return ease(Math.min(clip(top - (s.rank[i] - 1) * 256, 0, 256), s.join[i]));
}
function weigh(s, top) { // what is behind each wall, from the smallest rooms up
  const { n, push, heat, shut } = s, hard = s.k[2] < 0 ? 256 + ((s.k[2] * 225) >> 8) : 256 + ((s.k[2] * 200) >> 8);
  s.hard = hard;
  for (let i = NODES - 1; i > 0; i--) {
    const idle = ((sine(s, turn(s, 900 + (s.seed[i] & 1023)) + s.seed[i]) + sine(s, turn(s, 2100 + (s.seed[i] >> 6)) + s.seed[i] * 3)) * 74) >> 14;
    const own = s.warm[clip(256 + ((idle * hard) >> 8) + (heat[i] >> 8), 0, 511)];
    n[i] = 256, push[i] = own;
    if (i < CUTS) {
      const f = shut[i] = cut(s, i, top);
      n[i] += ((n[i * 2] + n[i * 2 + 1] - 256) * f) >> 8, push[i] += ((push[i * 2] + push[i * 2 + 1] - own) * f) >> 8;
    }
  }
}
function lay(s) { // where the walls are, how fast they go, and the rooms between them
  const { x0, x1, y0, y1, vx0, vx1, vy0, vy1, at, go, shut } = s;
  x0[1] = y0[1] = vx0[1] = vx1[1] = vy0[1] = vy1[1] = 0, x1[1] = W * 256, y1[1] = H * 256;
  let m = 0;
  for (let i = 1; i < NODES; i++) {
    if (i > 1 && !shut[i >> 1]) { if (i < CUTS) shut[i] = 0; continue; }
    if (i >= CUTS || !shut[i]) { s.leaf[m++] = i; continue; }
    if (i > 1) shut[i] = Math.min(shut[i], shut[i >> 1]);
    const l = i * 2, r = l + 1, f = at[i] >> 8, v = go[i] >> 8;
    x0[l] = x0[r] = x0[i], x1[l] = x1[r] = x1[i], y0[l] = y0[r] = y0[i], y1[l] = y1[r] = y1[i];
    vx0[l] = vx0[r] = vx0[i], vx1[l] = vx1[r] = vx1[i], vy0[l] = vy0[r] = vy0[i], vy1[l] = vy1[r] = vy1[i];
    if (s.way[i]) {
      x1[l] = x0[r] = x0[i] + (((x1[i] - x0[i]) * f) >> 12);
      vx1[l] = vx0[r] = vx0[i] + (((vx1[i] - vx0[i]) * f + (x1[i] - x0[i]) * v) >> 12);
    } else {
      y1[l] = y0[r] = y0[i] + (((y1[i] - y0[i]) * f) >> 12);
      vy1[l] = vy0[r] = vy0[i] + (((vy1[i] - vy0[i]) * f + (y1[i] - y0[i]) * v) >> 12);
    }
  }
  return s.rooms = m;
}
function tight(s) { // the room with the least space
  let best = 0, least = 1 << 30;
  for (let j = 0; j < s.rooms; j++) { const i = s.leaf[j], v = ((s.x1[i] - s.x0[i]) >> 4) * ((s.y1[i] - s.y0[i]) >> 4); if (v < least && s.heat[i] < 12000) least = v, best = i; }
  return best;
}
function burst(s, much) { const i = tight(s); s.heat[i] = Math.min(60000, s.heat[i] + much); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  const top = many(s);
  if (s.first) { weigh(s, top); for (let i = 1; i < CUTS; i++) s.at[i] = div(s.push[i * 2] * 4096, s.push[i * 2] + s.push[i * 2 + 1]) << 8; lay(s), tip(s, -1); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  let d = div(s.acc, 1000);
  const gone = d;
  s.acc -= d * 1000;
  if (input && input.btnPressed && input.btnPressed[0]) burst(s, 42000);
  if ((s.wait -= d) < 0) s.wait += 3400 + (draw16(s) >> 5), burst(s, (32000 * s.hard) >> 8);
  if ((s.swap -= d) < 0) { // a wall is drawn out, and goes back in the other way round
    s.swap += 7000 + (draw16(s) >> 4);
    if (!s.gone) { const i = 2 + draw16(s) % 14; if (s.shut[i] === 256) s.gone = i; }
  }
  if (s.gone > 0) { if ((s.join[s.gone] -= div(d * 77, 256) + 1) <= 0) s.join[s.gone] = 0, turned(s, s.gone), s.gone = -s.gone; }
  else if (s.gone < 0 && (s.join[-s.gone] += div(d * 77, 256) + 1) >= 256) s.join[-s.gone] = 256, s.gone = 0;
  weigh(s, top);
  while (d > 0) { // the walls, pushed from both sides
    const h = Math.min(d, 16);
    d -= h, s.ms = (s.ms + h) | 0;
    for (let i = 1; i < NODES; i++) s.heat[i] -= div(s.heat[i] * h, 2400);
    for (let i = 1; i < CUTS; i++) {
      const to = clip(div(s.push[i * 2] * 4096, s.push[i * 2] + s.push[i * 2 + 1]), 200, 3896) << 8;
      s.go[i] += div(((to - s.at[i]) * 7 - div(s.go[i] * 5, 2)) * h, 1000);
      s.at[i] = clip(s.at[i] + div(s.go[i] * h, 1000), 30000, 1018576);
    }
  }
  lay(s), tip(s, gone);
}
function turned(s, i) {
  let w = W, h = H;
  for (let z = 30 - Math.clz32(i); z >= 0; z--) if (s.way[i >> (z + 1)]) w >>= 1; else h >>= 1;
  const up = 1 - s.way[i];
  s.way[i] = up, s.at[i] = 524288, s.go[i] = 0;
  aim(s, i * 2, up ? w >> 1 : w, up ? h : h >> 1), aim(s, i * 2 + 1, up ? w >> 1 : w, up ? h : h >> 1);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 42 + i] * (256 - f) + LIGHT[l * 42 + 42 + i] * f) >> 8;
  for (let i = 0, j = 0; i < 1024; i++) {
    const v = i * 32 - 20480;
    while (j < 5 && v > STOP[j + 1]) j++;
    const h = clip(div((v - STOP[j]) * 1024, STOP[j + 1] - STOP[j]), 0, 1024);
    let a = 0, b = 0;
    for (let z = 2; z >= 0; z--) a = (a << 10) | ((one(j * 3 + z) * (1024 - h) + one(j * 3 + 3 + z) * h) >> 10), b = (b << 10) | ((one(21 + j * 3 + z) * (1024 - h) + one(24 + j * 3 + z) * h) >> 10);
    s.one[i] = a, s.two[i] = b;
  }
}
function tip(s, d) { // each room leans the way the whole panel does, a little behind, and its light piles up against a wall that comes in
  const steep = s.k[0] < 0 ? 256 + s.k[0] : 256 + ((s.k[0] * 400) >> 8);
  for (let i = 1; i < NODES; i++) {
    if (i > 1 && !s.shut[i >> 1]) continue;
    const w = Math.max(512, s.x1[i] - s.x0[i]) >> 4, h = Math.max(512, s.y1[i] - s.y0[i]) >> 4, cx = (s.x0[i] + s.x1[i]) >> 1, cy = (s.y0[i] + s.y1[i]) >> 1;
    const way = turn(s, 1180) + ((cx * 104 + cy * 52) >> 8) + s.seed[60], much = 14800 + ((sine(s, ((cy * 80 + cx * 50) >> 8) - turn(s, 1010)) * 13000) >> 14);
    const gx = ((((sine(s, way + 16384) * much) >> 14) * steep) >> 13) - div(clip(s.vx0[i] + s.vx1[i], -12000, 12000) * 10, w); // 4096 is e times as much an LED further on
    const gy = ((((sine(s, way) * much) >> 14) * steep) >> 13) - div(clip(s.vy0[i] + s.vy1[i], -12000, 12000) * 10, h);
    if (d < 0) s.tx[i] = clip(gx, -4000, 4000) << 4, s.ty[i] = clip(gy, -4000, 4000) << 4;
    else s.tx[i] += div((clip(gx, -4000, 4000) * 16 - s.tx[i]) * d, 360 + d), s.ty[i] += div((clip(gy, -4000, 4000) * 16 - s.ty[i]) * d, 360 + d);
  }
}
function fill(s) { // how dense the light is in the middle of each room, and how it runs off
  const all = s.n[1];
  for (let i = 1; i < NODES; i++) {
    if (i > 1 && !s.shut[i >> 1]) continue;
    const w = Math.max(64, s.x1[i] - s.x0[i]), h = Math.max(64, s.y1[i] - s.y0[i]), cx = (s.x0[i] + s.x1[i]) >> 1, cy = (s.y0[i] + s.y1[i]) >> 1;
    let gx = s.tx[i] >> 4, gy = s.ty[i] >> 4;
    const lean = s.grip[Math.min(1024, (Math.abs(gx) * (w >> 4)) >> 11)] + s.grip[Math.min(1024, (Math.abs(gy) * (h >> 4)) >> 11)]; // half a room times the slope, in sixty-fourths
    const room = s.ln[Math.min(2048, w >> 4)] + s.ln[Math.min(2048, h >> 4)], fair = 36909 - s.ln[Math.min(2048, all >> 4)] + 0; // ln 8192 less ln of how many share it
    let a = fair - room - lean, b = (((room - fair) * 3) >> 4) - lean;
    if (i > 1) { // a wall that is still coming in parts nothing yet
      const p = i >> 1, f = s.shut[p];
      if (f < 256) {
        const dx = cx - ((s.x0[p] + s.x1[p]) >> 1), dy = cy - ((s.y0[p] + s.y1[p]) >> 1), run = (s.gx[p] * dx + s.gy[p] * dy) >> 8;
        a = (a * f + (s.a[p] + run) * (256 - f)) >> 8, b = (b * f + (s.b[p] - run) * (256 - f)) >> 8;
        gx = (gx * f + s.gx[p] * (256 - f)) >> 8, gy = (gy * f + s.gy[p] * (256 - f)) >> 8;
      }
    }
    s.a[i] = a, s.b[i] = b, s.gx[i] = gx, s.gy[i] = gy;
  }
}
export function draw(display, params) {
  const s = params.st, { row, r, g, bl, part, one, two } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  fill(s);
  for (let y = 0; y < H; y++) {
    const from = y * 256;
    for (let j = 0; j < s.rooms; j++) {
      const i = s.leaf[j], tall = Math.min(s.y1[i], from + 256) - Math.max(s.y0[i], from);
      if (tall <= 0) continue;
      const gx = s.gx[i], a0 = s.x0[i], a1 = s.x1[i], first = a0 >> 8, last = (a1 - 1) >> 8;
      const over = (((first * 256 + 128 - ((a0 + a1) >> 1)) * gx) >> 8) + (((from + 128 - ((s.y0[i] + s.y1[i]) >> 1)) * s.gy[i]) >> 8);
      let a = s.a[i] + over + 20480, b = s.b[i] - over + 20480;
      for (let x = first; x <= last; x++, a += gx, b -= gx) {
        const c = one[clip(a >> 5, 0, 1023)] + two[clip(b >> 5, 0, 1023)];
        const wide = tall === 256 && x > first && x < last ? 256 : (Math.min(a1, x * 256 + 256) - Math.max(a0, x * 256)) * tall >> 8;
        if (wide === 256) { row[x] = c; continue; }
        part[x] = 1, r[x] += Math.min(255, c & 1023) * wide, g[x] += Math.min(255, (c >> 10) & 1023) * wide, bl[x] += Math.min(255, c >> 20) * wide;
      }
    }
    for (let x = 0; x < W; x++) {
      if (part[x]) { display.setPixel(x, y, Math.min(255, r[x] >> 8), Math.min(255, g[x] >> 8), Math.min(255, bl[x] >> 8)); part[x] = r[x] = g[x] = bl[x] = 0; continue; }
      const c = row[x];
      display.setPixel(x, y, Math.min(255, c & 1023), Math.min(255, (c >> 10) & 1023), Math.min(255, c >> 20));
    }
  }
}
