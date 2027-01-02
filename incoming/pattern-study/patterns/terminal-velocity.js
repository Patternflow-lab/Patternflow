// ===== Patternflow pattern =====
// Title:   Terminal Velocity
// Family:  terminal-velocity
// Idea:    x
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 827, sheet 829
// Round:   829
// ===============================
// @matrix 64x128
// @knobs Wall=-1..1, Turn=0..4, Bend=0..1, Fine=0.06..1
// Buttons: K1 tap drops a light

const W = 64, H = 128, TILE = 8;
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const LENS = 70, NEAR = 3277, EDGE = 1638400; // a thing one deep and one across is so many LEDs wide. Nothing nearer than this is drawn, 65536 to one deep. And how far off the panel a line may lie, 4096 to an LED
const STEP = [26214, 131072], DOWN = [820, 720], BACK = 13, SLABS = 73, PIVOT = 2, BLUR = 1200, NEARBY = 512, SOON = 128, CALM = 512; // from one slab to the next, and how often K4 halves that. How many slabs go by in a second, 1024 to one, and how many more with K4 up. How many are kept behind the eye, and in all
const ROUND = [357913941, 27306], LOOSE = 3651; // how far round each stands from the one before, 2^32 to a round, and what K2 adds. And how far each is off that
const REACH = [2540, 1393], ASIDE = [655, 901], BOW = [190, 340]; // how far from the middle a slab ends, 4096 to one, and how much more some do. How far the eye sways, and how far the shaft bows out with K3
const LOOK = [504, 1016, 128, 320], LEAN = [160, 448]; // where the middle of the depth lies, 16 to an LED, how far that wanders, and where K3 moves it
const WALL = [1311, 64226, 19661, 3277], TOP = [70, 120]; // how thick a slab is at the least, what would close the gap to the next one on its own side, and how K1 gets there
const DROP = [[-1258291, 2560], [262144, 2560], 6144], LAST = 10485760, LAMPS = 12, AGAIN = 614, KINDLE = 82, WAIT = [3072, 2560]; // a light starts just behind the eye at a speed, and the air holds it to another, 2^20 to one deep and by the 1024th of a second. How deep it is seen, how many there may be, and how long until the next
const INK = [[4, 4, 7], [38, 42, 70], [112, 120, 156], [204, 206, 218], [255, 250, 234]], HOT = [[60, 8, 10], [150, 24, 16], [236, 76, 26], [255, 160, 64], [255, 240, 200]]; // a wall by day, from turned away to turned to the light, and with a light going by

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    at: 20000, n: 0, lie: 0, turn: 0, sway: [0, 0, 0, 0, 0], next: 300, since: 1024, want: 0, rush: 0, lamp: [], two: new Int32Array(257), slab: [],
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  const r = s.seed;
  s.lie = deal(r, 1) * 65536;
  for (let i = 0; i < 5; i++) s.sway[i] = deal(r, 2 + i) * 65536;
}
function deal(seed, n) { // chance, 0 to 65535, the same for the same n
  let h = imul((seed ^ imul(n, 2654435761)) >>> 0, 1274126177) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 2246822519) >>> 0, h = (h ^ (h >>> 13)) >>> 0;
  return (h >>> 8) & 65535;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
function two(s, x) { // 2 to the x 65536ths, 16384 to one
  const i = x >> 16, f = (x >> 8) & 255, m = s.two[f] + (((s.two[f + 1] - s.two[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
const SWAY = [157000, 116000, 212000, 143000, 62000]; // how fast the eye sways and the daylight goes round, 2^32 to a round in a 1024th of a second

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  const was = s.k[1];
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  const spun = abs(s.k[1] - was);
  const rush = s.on && t ? min(4096, div(spun * 64, t)) : 0;
  s.rush += div((rush - s.rush) * min(t, rush > s.rush ? SOON : CALM), rush > s.rush ? SOON : CALM), s.on = 1;
  const [k1, k2, k3, k4] = s.k;
  const turn = (ROUND[0] + k2 * ROUND[1]) >>> 0;
  s.at += ((DOWN[0] + ((DOWN[1] * k4) >> 16)) * t) >> 4; // 65536 to a slab
  while (s.at >= 65536) s.at -= 65536, s.n = (s.n + 1) >>> 0, s.lie = (s.lie + turn) >>> 0;
  for (let i = 0; i < 5; i++) s.sway[i] = (s.sway[i] + SWAY[i] * t) >>> 0;
  s.next -= t, s.since = min(1024, s.since + t);
  if (input && input.btnPressed && input.btnPressed[0]) s.want = 1;
  const tapped = s.want && s.since >= AGAIN; // a tap too soon after the last one waits its turn
  for (const q of s.lamp) q.on = min(256, q.on + div(256 * t, KINDLE)), q.v += ((DROP[2] - q.v) * t) >> 9, q.z += q.v * t;
  s.lamp = s.lamp.filter((q) => q.z < LAST);
  if (tapped || s.next <= 0) {
    if (s.lamp.length === LAMPS) s.lamp.shift();
    const from = DROP[tapped ? 1 : 0]; // a hand throws it
    s.lamp.push({ z: from[0], v: from[1], on: tapped ? 77 : 256 });
    if (tapped) s.since = s.want = 0;
    s.next = s.next > 0 ? max(s.next, AGAIN) : WAIT[0] + ((deal(s.seed, s.n ^ 1431655765) * WAIT[1]) >> 16);
  }

  const fine = k4 >> 2, gap = (STEP[0] * two(s, -((STEP[1] >> 4) * fine >> 10))) >> 14, gone = (gap * (s.at >> 2)) >> 14; // 65536 to one deep
  const w = k1 >> 2, full = (w * (WALL[2] - ((w * WALL[3]) >> 14))) >> 14, thick = WALL[0] + ((div(gap * WALL[1], turn >>> 16) >> 2) * full >> 12);
  const bow = k3 >> 2, far = (gap * (SLABS - BACK)) >> 4; // as deep as the last slab, 4096 to one
  const ca = (ASIDE[0] * sine(s.sway[0] >>> 16)) >> 14, cb = (ASIDE[1] * sine(s.sway[1] >>> 16)) >> 14, lx = cosine(s.sway[4] >>> 16), ly = sine(s.sway[4] >>> 16);
  s.mx = LOOK[0] + ((LOOK[2] * sine(s.sway[2] >>> 16) - LEAN[0] * bow) >> 14), s.my = LOOK[1] + ((LOOK[3] * sine(s.sway[3] >>> 16) + LEAN[1] * bow) >> 14); // 16 to an LED
  const bare = max(0, k1 - 32768) >> 1; // past the middle K1 lights the top sides too
  s.slab.length = 0;
  for (let j = 0; j < SLABS; j++) {
    const z = (j - BACK + 1) * gap - gone, under = z + thick;
    if (under < NEAR * 2) continue;
    const n = (s.n + j) >>> 0, a = (s.lie + imul(j - BACK - PIVOT, turn) + (deal(s.seed, imul(n, 2)) - 32768) * LOOSE) >>> 16, nx = cosine(a), ny = sine(a), r = REACH[0] + ((REACH[1] * deal(s.seed, imul(n, 2) + 1)) >> 16);
    const edge = (q) => { // how far from the middle it ends at that depth, 4096 to an LED, and the depth itself, 65536 to one over it
      const v = q >> 8, b = (((v * v) >> 8) * bow) >> 14, i = floor(4294967296 / q);
      return [floor((r - ((nx * (ca - ((b * BOW[0]) >> 8)) + ny * (cb + ((b * BOW[1]) >> 8))) >> 14)) * i * LENS / 65536), i];
    };
    const [d0, w0] = edge(max(z, NEAR)), e1 = edge(under), d1 = min(e1[0], d0 - 4096), w1 = e1[1]; // no wall is thinner than an LED
    const slope = min(6000, floor((w0 - w1) * 4096 / (d0 - d1)));
    const lit = ((((nx * lx + ny * ly) >> 14) + 16384) >> 7), zm = (max(0, z) >> 4) + min(2048, (thick * 26) >> 10); // 256 to turned to the light. 4096 to one deep
    const f = div(BLUR * 256, BLUR + ((max(0, abs(((j - BACK - PIVOT) << 8) - (s.at >> 8)) - NEARBY) * s.rush) >> 8)); // what swings round too fast to follow goes dark
    let hot = 0, above = 0;
    for (const q of s.lamp) { // it shines farther back than ahead
      const a = (zm - (q.z >> 8)) >> 2, x = (a * a) >> 8, g = max(0, 4096 - (a < 0 ? x >> 2 : (x * 3) >> 2));
      hot += (((g * g) >> 12) * q.on) >> 8;
      if (a > 0) above += ((((g * g) >> 12) * q.on >> 8) * min(512, a)) >> 9; // from above, and not at all from below
    }
    hot = (min(256, hot >> 4) * f) >> 8, above = (min(256, above >> 4) * f) >> 8;
    const faint = (((two(s, -zm * 4) * clip(div((far - zm) * 1024, far), 0, 256)) >> 8) * f) >> 8; // 16384 to one
    const c = paint(((62 + ((194 * lit) >> 8)) * faint) >> 14, 41 + ((214 * lit) >> 8), hot), flat = TOP[0] + ((TOP[1] * deal(s.seed, imul(n, 2) + 77)) >> 16), up = bare ? paint((((flat * faint) >> 14) * bare) >> 14, 90 + flat, (above * bare) >> 14) : 0;
    s.slab.push({ nx, ny, d0: z < NEAR ? 1e9 : clip(d0, -EDGE, EDGE) * 64, d1: clip(d1, -EDGE, EDGE) * 64, w0, w1, slope, c, up });
  }
}
function paint(cold, warm, hot) { // ten bits a colour, so that four of them add up in one go
  const c = [0, 1, 2].map((i) => { const a = shade(INK, min(255, cold), i); return a + (((shade(HOT, min(255, warm), i) - a) * hot) >> 8); });
  return c[0] * 1048576 + c[1] * 1024 + c[2];
}
function shade(list, v, i) { // along the list, 0 to 255
  const j = v >> 6;
  return list[j][i] + (((list[j + 1][i] - list[j][i]) * (v & 63)) >> 6);
}

const SPOT = [[2, 6], [6, 14], [14, 10], [10, 2]]; // four looks at every LED, 16 to an LED
export function draw(display, params) {
  const s = params.st, near = [];
  for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) {
    const cx = (tx + TILE / 2) * 16 - s.mx, cy = (ty + TILE / 2) * 16 - s.my;
    let cover = 0;
    near.length = 0;
    for (const e of s.slab) { // only what reaches into these 64 LEDs, and nothing behind what fills them
      if (e.w0 <= cover) break;
      const u = e.nx * cx + e.ny * cy, out = (abs(e.nx) + abs(e.ny)) * (TILE * 8);
      if (u + out <= e.d1) continue;
      near.push(e);
      if (u - out >= e.d0) break;
      if (u - out > e.d1) cover = max(cover, e.w1 + ((((u - out - e.d1) >> 8) * e.slope) >> 10));
    }
    for (let y = ty; y < ty + TILE; y++) for (let x = tx; x < tx + TILE; x++) {
      let sum = 0;
      for (const [a, b] of SPOT) {
        const px = x * 16 + a - s.mx, py = y * 16 + b - s.my;
        let best = 0, c = 0;
        for (const e of near) {
          if (e.w0 <= best) break;
          const u = e.nx * px + e.ny * py;
          if (u <= e.d1) continue;
          if (u >= e.d0) { best = e.w0, c = e.up; continue; }
          const w = e.w1 + ((((u - e.d1) >> 8) * e.slope) >> 10);
          if (w > best) best = w, c = e.c;
        }
        sum += c;
      }
      display.setPixel(x, y, sum >>> 22, (sum >>> 12) & 255, (sum >>> 2) & 255);
    }
  }
}
