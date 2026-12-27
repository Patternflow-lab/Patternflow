// ===== Patternflow pattern =====
// Title:   Strike a Light
// Family:  burnthrough
// Fabric:  burn
// Card:    paper-burn
// Idea:    Fire is eating its way down through a pile of paper, deep blue and violet. Two holes are punched in the top sheet, creep, then run together with a thin white-hot edge, and the colour that shows through them is a sheet that catches in its turn.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Osher and Sethian's level sets, 1988, the way a computer follows a flame front, with paper that burns faster along its grain. Pattern round 731
// Round:   731
// ===============================
// @matrix 64x128
// @knobs Climb=-1..1, Holes=1..8, Ragged=-1..1, Paper=0..1
// Buttons: K1 tap strikes a match on the sheet that is burning, and the fire already in it leaps.
// Knob 1: Climb. Which way the fire goes: down from the top edge at one end, out from holes in the middle, and up from the bottom edge at the other.
// Knob 2: Holes. How many places each sheet catches in, from one to eight.
// Knob 3: Ragged. The edge of the burn, from clean round holes to torn, bitten paper.
// Knob 4: Paper. The colours of the pile, from paper seen at night, through the same sheets with a lamp on them, to pale paper in daylight. A deep sheet and a lit one take turns, and every one is cool, so the only warm thing is the fire.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333, GW = 34, GH = 66, CELLS = GW * GH; // a tick is in microseconds, 30 a second; a cell is two LEDs square, with a rim of one cell round the panel
const DEEP = 3, FAR = -30000, DONE = 7168, GONE = 3584, KINDS = 6, MOST = 24; // sheets alight at once; paper no fire is near; as burnt as is worth counting; far enough past the edge to be clear of it
const PILE = [ // three piles of six sheets, a deep one and a lit one by turns: hue, 256 to a sixth of the wheel, then how strong and how bright, at the top of the panel and at the bottom
  [[985, 232, 96, 1040, 236, 56], [1180, 205, 205, 1215, 220, 140], [860, 238, 88, 905, 240, 52], [925, 215, 225, 985, 225, 165], [1262, 235, 84, 1300, 235, 50], [788, 238, 200, 830, 240, 135]],
  [[985, 228, 145, 1035, 232, 102], [1175, 175, 245, 1205, 195, 200], [855, 232, 135, 900, 236, 95], [915, 190, 250, 970, 205, 215], [1258, 225, 135, 1295, 228, 95], [785, 215, 235, 825, 225, 180]],
  [[960, 150, 215, 1010, 170, 185], [1140, 72, 255, 1165, 105, 250], [840, 150, 205, 880, 170, 172], [890, 80, 255, 940, 115, 250], [1225, 130, 205, 1255, 155, 172], [770, 75, 250, 810, 110, 232]],
];
const EDGE = [ // the edge of a sheet, from the paper to what lies under it: 256ths of an LED, a colour, and how much of it while the fire creeps and while it runs
  [-2048, 0x801008, 0, 0], [-1100, 0x801008, 0, 0], [-430, 0xa01808, 0, 16], [-290, 0xb81c08, 100, 180], [-120, 0xd83018, 200, 250], [60, 0xf86818, 250, 256], [260, 0xffb850, 230, 256],
  [520, 0xfff0c0, 120, 256], [800, 0xffa040, 90, 250], [1080, 0xff9850, 70, 150], [1320, 0xffc8a0, 40, 80], [1600, 0xffd8c0, 16, 34], [1980, 0xffd8c0, 0, 0],
];
const SPAN = [300, 256, 210, 182, 163, 149, 138, 128]; // how far the fire goes in a sheet with so many holes, so that every sheet lasts as long
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const ramp = (a, b, v, from, over) => mix(a, b, Math.floor(((v - from) * 256) / over));
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
function hsv(h, s, v) {
  h = (h + 1536) % 1536;
  const f = h & 255, lo = v - ((v * s) >> 8), up = lo + (((v - lo) * f) >> 8), dn = v - (((v - lo) * f) >> 8), c = h >> 8;
  const r = c === 0 || c === 5 ? v : c === 1 ? dn : c === 4 ? up : lo, g = c === 1 || c === 2 ? v : c === 0 ? up : c === 3 ? dn : lo, b = c === 3 || c === 4 ? v : c === 2 ? up : c === 5 ? dn : lo;
  return (r << 16) | (g << 8) | b;
}
// The grain of the paper, how fast each spot burns: a tile 64 by 64 that joins up with itself.
const N = new Uint8Array(4096);
const knot = (x, y, c, s) => hash((Math.floor(y / c) & (64 / c - 1)) * 64 + (Math.floor(x / c) & (64 / c - 1)) + s) & 255;
const ease = (t, c) => Math.floor((t * t * (3 * c - 2 * t) * 256) / (c * c * c));
function grain() {
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    let sum = 0;
    for (let o = 0; o < 3; o++) {
      const c = 16 >> o, s = 1000 + o * 8000, fx = ease(x % c, c), fy = ease(y % c, c);
      sum += [110, 90, 56][o] * mix(mix(knot(x, y, c, s), knot(x + c, y, c, s), fx), mix(knot(x, y + c, c, s), knot(x + c, y + c, c, s), fx), fy);
    }
    N[y * 64 + x] = clip(((((sum >> 8) - 128) * 7) >> 2) + 128, 0, 255);
  }
}
const tint = new Int32Array(96), creep = new Int16Array(96), rush = new Int16Array(96);
function edges() { // the edge of a sheet, a quarter of an LED to a place, from 8 LEDs before it to 16 past
  for (let j = 0, e = 0; j < 96; j++) {
    const d = j * 64 - 2048;
    while (e < EDGE.length - 2 && d >= EDGE[e + 1][0]) e++;
    const p = EDGE[e], q = EDGE[e + 1], u = Math.min(256, Math.floor(((d - p[0]) * 256) / (q[0] - p[0])));
    tint[j] = blend(p[1], q[1], u), creep[j] = mix(p[2], q[2], u), rush[j] = mix(p[3], q[3], u);
  }
}
const row = new Int16Array(GW), paper = new Int32Array(DEEP + 1), top = new Int32Array(DEEP + 1), foot = new Int32Array(DEEP + 1), at = new Int32Array(DEEP), from = new Int8Array(GW), lead = new Int32Array(DEEP);
// One sheet that is alight. b says how far past each cell the edge of the fire is, 256ths of an LED: under 0 it is still paper.
const sheet = () => ({ b: new Int16Array(CELLS), age: 0, leap: 0, off: 0, n: 0, burnt: 0, low: FAR, heat: 0, pace: 0, much: new Int16Array(96), px: new Int16Array(MOST), py: new Int16Array(MOST) });
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), L: [sheet(), sheet(), sheet()], live: 0, kind: 0, seed: 0, count: 0, rest: 0 });

function lay(s) { // the next sheet down
  const l = s.L[s.live++];
  l.b.fill(FAR), l.age = 0, l.leap = 0, l.n = 0, l.burnt = 0, l.low = FAR, l.heat = 0, l.pace = 0, l.off = hash(s.seed + s.count++) & 4095;
}
// A match held to sheet i, at the best of 24 places. By itself the fire starts well inside a hole in the sheet above and away from its own other holes. A tap finds the paper that is farthest from any fire.
function light(s, i, tap) {
  const l = s.L[i], over = i ? s.L[i - 1].b : null, climb = s.k[0];
  let best = -0x7fffffff, bx = 0, by = 0;
  for (let c = 0; c < 24; c++) {
    const h = hash(s.seed + s.count++), x = 3 + (h % 28);
    let y = s.kind || i ? 5 + ((h >>> 8) % 56) : 20 + ((h >>> 8) % 26), d = over ? Math.min(1800, over[y * GW + x]) : 0;
    if (tap) d -= l.b[y * GW + x];
    else {
      y = climb > 0 ? mix(y, 64 - (y >> 4), climb) : mix(y, 1 + (y >> 4), -climb);
      let near = 4000;
      for (let j = 0; j < l.n; j++) near = Math.min(near, (x - l.px[j]) * (x - l.px[j]) + (y - l.py[j]) * (y - l.py[j]));
      d = (over ? Math.min(1800, over[y * GW + x]) : 0) + near * 4;
    }
    if (d > best) best = d, bx = x, by = y;
  }
  const wide = tap ? 256 : 256 - ((Math.abs(climb) * 150) >> 8); // a match at the edge of the sheet lights a length of it
  if (l.n < MOST) l.px[l.n] = bx, l.py[l.n++] = by;
  for (let y = 0, c = 0; y < GH; y++) for (let x = 0; x < GW; x++, c++) { // the paper round a hole falls away like a cone, which is what the edge runs down
    const dx = ((x - bx) * wide) >> 8, v = 256 - root((dx * dx + (y - by) * (y - by)) * 1024) * 16;
    if (v > l.b[c]) l.b[c] = v;
  }
}
function burn(l, climb, rag, holes) {
  const b = l.b, w = Math.abs(climb), fast = 270 + ((w * 330) >> 8), slow = 242 - ((w * 212) >> 8), U = climb < 0 ? slow : fast, D = climb < 0 ? fast : slow;
  const amp = rag < 0 ? mix(92, 0, -rag) : mix(92, 150, rag), a = l.age++;
  let v = a < 10 ? 400 : a < 20 ? ramp(400, 64, a, 10, 10) : a < 40 ? 64 : a < 72 ? ramp(64, 216, a, 40, 32) : 216; // it punches through, creeps for the rest of a second, then runs, 256ths of an LED a tick
  const blow = a < 20 || l.leap ? 1 : 0, old = clip(a - 130, 0, 200); // both of those go the same way on every side, and a sheet that has been alight for four seconds gives way everywhere at once
  if (l.leap) v = Math.max(v, l.leap * 20), l.leap--;
  else if (a < 10 || a >= 40) v = Math.min(400, (v * SPAN[holes - 1]) >> 8);
  l.pace = v, l.heat += ((Math.min(256, 90 + v) - l.heat) * 74) >> 8;
  let burnt = 0, low = 32767;
  for (let x = 0; x < GW; x++) row[x] = b[GW + x];
  for (let y = 1; y < GH - 1; y++) {
    let c = y * GW + 1, left = b[c];
    const ny = ((y + (l.off >> 6)) & 63) << 6;
    for (let x = 1; x < GW - 1; x++, c++) {
      const was = b[c], up = row[x];
      let now = was;
      if (was > 0) burnt++, now = Math.min(DONE, was + v);
      else {
        const right = x < GW - 2 ? b[c + 1] : was, down = y < GH - 2 ? b[c + GW] : was; // the four round it as they were before this tick
        const gx = Math.max(left - was, right - was, 0), gy = Math.max(((down - was) * U) >> 8, ((up - was) * D) >> 8, 0);
        const f = Math.max(28, 128 + (((N[ny | ((x + l.off) & 63)] - 128) * amp) >> 7));
        if (blow) now = was + ((v * f) >> 7);
        else if (gx || gy) { // how steep the way to the fire is
          const hi = Math.max(gx, gy), lo = Math.min(gx, gy), g = Math.min(4000, Math.max(hi, (hi * 7 + lo * 4) >> 3));
          now = was + Math.min(Math.max(left, right, up, down) - was, ((g * v * f) >> 16) + 1) + old;
        }
      }
      left = row[x] = was, b[c] = now;
      if (now < low) low = now;
    }
  }
  l.burnt = burnt, l.low = low;
  for (let x = 1; x < GW - 1; x++) b[x] = b[GW + x], b[(GH - 1) * GW + x] = b[(GH - 2) * GW + x]; // the rim is as the cell beside it
  for (let c = 0; c < CELLS; c += GW) b[c] = b[c + 1], b[c + GW - 1] = b[c + GW - 2];
}
function step(s) {
  const { k, L } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  s.rest -= s.rest > 0 ? 1 : 0;
  if (!s.live) lay(s);
  for (let i = 0; i < s.live; i++) burn(L[i], k[0], k[2], (k[1] + 128) >> 8);
  const l = L[s.live - 1];
  if (l.n < (k[1] + 128) >> 8 && l.age < 50 && l.age & 1) light(s, s.live - 1, 0); // one match after another, and more of them at once when the knob goes up
  if (s.live < DEEP && l.burnt > 1400 && l.age > 66) lay(s);
  if (s.live > 1 && L[0].low > GONE) L.push(L.shift()), s.live--, s.kind = (s.kind + 1) % KINDS;
}
export function setup(params) { params.st = newState(), grain(), edges(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0;
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest && s.live) { // a third of a second goes by before it takes another
    let i = 0;
    while (i < s.live - 1 && s.L[i].burnt > 1400) i++;
    light(s, i, 1), s.L[i].leap = 20, s.rest = 10;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { L, k, live } = s, t = Math.min(511, k[3] * 2), set = t >> 8, f = t & 255, fray = k[2] < 0 ? mix(3, 0, -k[2]) : mix(3, 5, k[2]);
  for (let i = 0; i <= live; i++) {
    const p = PILE[set][(s.kind + i) % KINDS], q = PILE[set + 1][(s.kind + i) % KINDS], c = (j) => mix(p[j], q[j], f);
    top[i] = hsv(c(0), c(1), c(2)), foot[i] = hsv(c(3), c(4), c(5));
  }
  for (let i = 0; i < live; i++) {
    lead[i] = (L[i].pace * (s.acc >> 5)) >> 10; // how far the fire has gone since the last tick
    for (let j = 0; j < 96; j++) L[i].much[j] = mix(creep[j], rush[j], L[i].heat);
  }
  for (let y = 0; y < H; y++) {
    for (let i = 0; i <= live; i++) paper[i] = blend(top[i], foot[i], y * 2);
    const cy = ((y + 1) >> 1) * GW, wy = y & 1 ? 3 : 1; // the row of cells over this row of LEDs, and how much of it, quarters
    if (y & 1 || !y) for (let q = 0; q < GW - 1; q++) { // between four cells there is often nothing but one flat sheet, and that is all these LEDs need to know
      const c = cy + q;
      let i = 0;
      while (i < live && Math.min(L[i].b[c], L[i].b[c + 1], L[i].b[c + GW], L[i].b[c + GW + 1]) >= 2048) i++;
      from[q] = i === live || Math.max(L[i].b[c], L[i].b[c + 1], L[i].b[c + GW], L[i].b[c + GW + 1]) < -1524 ? -1 - i : i;
    }
    for (let x = 0; x < W; x++) {
      const c = cy + ((x + 1) >> 1), wx = x & 1 ? 3 : 1, first = from[(x + 1) >> 1];
      let i = first < 0 ? -1 - first : first;
      if (first < 0) { const v = paper[i]; display.setPixel(x, y, (v >> 16) & 255, (v >> 8) & 255, v & 255); continue; }
      for (; i < live; i++) { // down through the holes to the first sheet that is still there
        const b = L[i].b;
        let d = (((b[c] * wx + b[c + 1] * (4 - wx)) * wy + (b[c + GW] * wx + b[c + GW + 1] * (4 - wx)) * (4 - wy)) >> 4) + lead[i];
        if (d > -1100 && d < 1100) d += (N[((y * 3) & 63) * 64 + ((x * 3) & 63)] - 128) * fray; // the fibres
        at[i] = d;
        if (d < 0) break;
      }
      let v = paper[i];
      for (let j = i < live ? i : live - 1; j >= first; j--) { // and back up, with the edge of every sheet on the way
        const q = (at[j] + 2048) >> 6;
        if (q >= 0 && q < 96) v = blend(v, tint[q], L[j].much[q]);
      }
      display.setPixel(x, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
  }
}
