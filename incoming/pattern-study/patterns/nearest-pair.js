// ===== Patternflow pattern =====
// Title:   Nearest Pair
// Family:  nearestpair
// Idea:    There is nothing here but twenty white dots. The two that lie nearest one another are put in a box. The box now counts as one of them, and again the two nearest are put in a box, seventeen times over. Near is not the same all over: towards the top two on one level count as near, and towards the bottom two above one another do. No box is drawn. It is strung with threads one LED thick. Each box has a line across it somewhere about the middle of the panel, lower in a wide box and higher in a tall one. Above the line the threads lie, violet, and below it they stand, gold, white where the light comes in and dark at the far end. A small box is strung close and a large one wide. Three of the dots have a push. A dot with a push flies straight on, with a short white thread behind it as straight as the others, and pulls the boxes it is in along with it. It comes back off the edge, and when it strikes another it stops dead and the other flies on. At a strike every box these two were in comes apart, and what is left loose is put in boxes again.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 781, sheet 783; joining the two nearest over and over is an old way to sort things into kinds (K. Florek and others, 1951; P. H. A. Sneath, 1957), and boxes in boxes round what is near is how a picture made by tracing rays finds what a ray can hit (S. Rubin and T. Whitted, 1980; B. Walter and others, 2008)
// Round:   783
// ===============================
// @matrix 64x128
// @knobs Ruler=-1..1, Join=0..3, Fill=-1..1, Tilt=0.1..1
// Buttons: K1 tap throws every dot straight out to the edge in the frame it is pressed, and the next one throws them all back across. Until they have landed the boxes are a few long threads, and a tap while they are in the air turns them round
//
// Knob 1: how much of the panel stands. It opens in the middle, violet lying at the top and gold standing at the bottom. To the right the gold climbs in every box until all of it stands, and to the left the violet comes down until all of it lies
// Knob 2: how many dots there are. All the way to the left there are five and two boxes round them, and most of the panel is black. To the right there is one dot more and then one more, and with each a box. It opens at twenty, two thirds of the way, and all the way to the right there are thirty and everything is in one box
// Knob 3: how full a box is. To the left every other thread goes out, and then every other one of those, until there are a few to a box. To the right the threads get thicker until they touch, and all the way to the right every box is one plane of light
// Knob 4: how the boxes stand. It opens all the way to the left, where they are upright. To the right they tip over, threads and all, and as they do other dots come to be the nearest, until all the way to the right every box stands on a corner
//
// Everything after this line is whole numbers, and firmware does the same sums. A knob is read as it stands in every frame and nothing follows it.
const W = 64, H = 128, N = 30, MOST = 2 * N - 1, PUSHES = 3, ALL = (1 << N) - 1; // the most dots there can be, and the most boxes with the dots counted, how many pushes there are, and every dot, a bit for each
const SLICE = 4000, REST = 42; // how often a dot can move on by one LED, in millionths of a second, and how many of those the boxes hold before a strike can take them apart again
const VX = [61, 104, 150], VY = [97, 83, 47], LED = 250; // how fast a dot with each push goes, LEDs a second, across and down, and what one LED comes to when that is added up once a slice
const RULE = [64, 160, 256, 410, 1024]; // what one LED across counts, 256 for one, and the same read backwards for one down, from the top of the panel to the bottom
const DOTS = [5, 11, 20, 30], LOOSE = [3, 3, 3, 1]; // K2's, how many dots there are, and how many of them and of their boxes are left in no other box
const VIOLET = [0, 0, 0, 40, 0, 110, 110, 10, 255, 170, 70, 255, 245, 225, 255], GOLD = [0, 0, 0, 78, 44, 0, 226, 132, 0, 255, 164, 0, 255, 246, 205]; // from no light to all of it
const LOW = [-256, 0, -256, 26], HIGH = [256, 768, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs, sign } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const met = (s, i, x, y, n) => { for (let j = 0; j < n; j++) if (j !== i && abs(x - s.x[j]) < 3 && abs(y - s.y[j]) < 3) return j; return -1; }; // the dot that is there already
const flown = (s, m) => m * 7 < s.n - 2; // one dot in seven or so has a push, three at most
const edge = (x, y) => x < 1 || y < 1 || x > W - 2 || y > H - 2;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { x: ints(N), y: ints(N), thrown: ints(N), who: ints(PUSHES), vx: ints(PUSHES), vy: ints(PUSHES), ax: ints(PUSHES), ay: ints(PUSHES), k: ints(4), box: ints(MOST * 4), live: ints(N), pair: ints(MOST * 2), to: ints(MOST), has: ints(MOST), made: N, cut: ALL, rest: 0, turn: 0, hold: 0, want: 0, lean: 0, still: 0, loose: 0, ink: ints(512), on: new Uint8Array(W * H), flat: ints(MOST), n: 0, burst: 0, hush: 0, tick: 0, out: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 512; i++) {
    const of = i < 256 ? VIOLET : GOLD, j = ((i & 255) >> 6) * 3, f = i & 63;
    for (let z = 0; z < 3; z++) s.ink[i] = s.ink[i] * 256 + ((of[j + z] * (64 - f) + of[j + 3 + z] * f) >> 6);
  }
  for (let i = 0; i < N; i++) s.has[i] = 1 << i;
  for (let m = 0; m < PUSHES; m++) s.who[m] = m, s.vx[m] = roll(s, 2) ? VX[m] : -VX[m], s.vy[m] = roll(s, 2) ? VY[m] : -VY[m];
}
const push = (s, m, dx, dy) => { // the dot that has the push goes on by one LED, or strikes another and stops
  const i = s.who[m], x = s.x[i] + dx, y = s.y[i] + dy;
  if (s.thrown[i]) return;
  if (edge(x, y)) { if (dx) s.vx[m] = -s.vx[m]; else s.vy[m] = -s.vy[m]; return; }
  const j = met(s, i, x, y, s.n);
  if (j < 0) { s.x[i] = x, s.y[i] = y; return; }
  for (let q = 0; q < PUSHES; q++) if (s.who[q] === j) s.who[q] = i;
  s.who[m] = j, s.cut |= 1 << i | 1 << j; // and at a strike the boxes these two are in come apart
  const off = dx ? s.y[j] - y : s.x[j] - x; // struck off its middle, it flies off to that side
  if (off) { if (dx) s.vy[m] = sign(off) * abs(s.vy[m]); else s.vx[m] = sign(off) * abs(s.vx[m]); }
};
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { x, y, thrown } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.1];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (input && input.btnPressed && input.btnPressed[0]) {
    s.out = s.out ? 0 : 1, s.burst = 1;
    for (let i = 0; i < s.n; i++) {
      const u = 2 * x[i] - W + 1, v = 2 * y[i] - H + 1, way = thrown[i] ? ((thrown[i] + 1) & 3) + 1 : 2 * abs(u) > abs(v) ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 4; // the edge it is nearest to, and one still in the air turns round
      thrown[i] = s.out || thrown[i] ? way : ((way + 1) & 3) + 1;
    }
  }
  const n = pick(DOTS, s.k[1]), loose = pick(LOOSE, s.k[1]);
  if (n !== s.n || loose !== s.loose) s.loose = loose, s.turn = 1;
  for (; s.n > n; thrown[s.n] = 0) s.n--;
  for (; s.n < n; s.n++) for (let g = 0, room = -1; g < 4; g++) { // of four places a new dot comes down in the emptiest
    const u = 1 + roll(s, W - 2), v = 1 + roll(s, H - 2);
    let free = 1 << 20;
    for (let j = 0; j < s.n; j++) free = min(free, (u - x[j]) * (u - x[j]) + (v - y[j]) * (v - y[j]));
    if (free > room) room = free, x[s.n] = u, y[s.n] = v;
  }
  for (let m = 0; m < PUSHES; m++) for (let j = 0; s.who[m] >= n; j++) if (!s.who.includes(j)) s.who[m] = j; // and the push of one that is gone goes to another
  const tip = (((s.k[3] - 26) * 256) / 230) | 0;
  s.want = tip - ((tip * (256 - tip) * 88) >> 16); // how far the boxes are to tip over, 256 for 45 degrees, in even steps of the angle
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (; s.tick >= SLICE; s.tick -= SLICE) {
    if (s.rest) s.rest--;
    if (s.hold) s.hold--;
    if (s.still) s.still--;
    if (s.hush) s.hush--;
    for (let i = 0; i < s.n; i++) if (thrown[i]) {
      const w = thrown[i], u = x[i] + (w === 1 ? 1 : w === 3 ? -1 : 0), v = y[i] + (w === 2 ? 1 : w === 4 ? -1 : 0);
      if (edge(u, v) || met(s, i, u, v, s.n) >= 0) { thrown[i] = 0; if (!thrown.some((q) => q)) s.cut = ALL, s.rest = 0; } else x[i] = u, y[i] = v;
    }
    for (let m = 0; m < PUSHES && flown(s, m); m++) {
      if ((s.ax[m] += abs(s.vx[m])) >= LED) s.ax[m] -= LED, push(s, m, sign(s.vx[m]), 0);
      if ((s.ay[m] += abs(s.vy[m])) >= LED) s.ay[m] -= LED, push(s, m, 0, sign(s.vy[m]));
    }
  }
}
const span = (s, n, a, b) => { const { box } = s; for (let z = 0; z < 4; z++) box[n * 4 + z] = (z & 1 ? max : min)(box[a * 4 + z], box[b * 4 + z]); }; // the box round two others
const join = (s) => { // the boxes that came apart are gone, and of what is left the two nearest go into one box, until there are as many as K2 says
  const { box, live, pair, has, flat, to } = s, last = s.made; // near is how much lies between two and how far it is round both
  let left = 0, held = 0; // how many lie loose, and the dots that are in a box already, from the last one made back
  s.made = N;
  for (let i = N; i < last; i++) if (!(has[i] & s.cut)) { // a box none of them is in stays as it is
    const n = to[i] = s.made++, a = pair[i * 2], b = pair[i * 2 + 1];
    pair[n * 2] = a < N ? a : to[a], pair[n * 2 + 1] = b < N ? b : to[b], has[n] = has[i], flat[n] = flat[i], span(s, n, pair[n * 2], pair[n * 2 + 1]);
  }
  for (let i = s.made - 1; i >= 0; i--) if (!(held & has[i]) && (i >= N || i < s.n)) live[left++] = i, held |= has[i];
  s.rest = REST + (max(0, s.k[2]) >> (s.cut === ALL ? 0 : 2)), s.cut = 0, s.turn = 0; // the fuller a box, the longer it holds
  for (; left > s.loose; left--) {
    let best = 1 << 30, one = 0, two = 0;
    for (let i = 1; i < left; i++) for (let j = 0, p = live[i] * 4; j < i; j++) {
      const q = live[j] * 4, x = max(box[p], box[q]) - min(box[p + 1], box[q + 1]), y = max(box[p + 2], box[q + 2]) - min(box[p + 3], box[q + 3]);
      const w = max(box[p + 1], box[q + 1]) - min(box[p], box[q]), h = max(box[p + 3], box[q + 3]) - min(box[p + 2], box[q + 2]);
      const at = clip(1024 + ((min(box[p + 2], box[q + 2]) + max(box[p + 3], box[q + 3])) * 3 >> 1), 0, 2048) >> 1; // the ruler goes from one end to the other down the panel
      const far = pick(RULE, at) * (max(0, x) + w) + pick(RULE, 1024 - at) * (max(0, y) + h);
      if (far < best) best = far, one = i, two = j;
    }
    const n = s.made++, a = pair[n * 2] = live[one], b = pair[n * 2 + 1] = live[two];
    has[n] = has[a] | has[b], span(s, n, a, b), live[two] = n, live[one] = live[left - 1];
    flat[n] = clip((box[n * 4 + 1] - box[n * 4] - box[n * 4 + 3] + box[n * 4 + 2]) >> 1, -160, 160); // how far below the middle its line lies, and it stays there for as long as the box lasts, whatever becomes of its shape
  }
};
const under = (a, b) => (a >= 0 ? (a / b) | 0 : -(((b - 1 - a) / b) | 0)); // divided and rounded down
export function draw(display, params) {
  const s = params.st, { box, on, k, ink, flat } = s, fly = s.thrown.some((q) => q); // whether a tap still has a dot in the air
  if (s.want !== s.lean && !s.still) s.lean = s.want, s.still = REST;
  let long = 256;
  while (long * long < 65536 + s.lean * s.lean) long++;
  const a = (65536 / long) | 0, b = ((s.lean * 256) / long) | 0; // the frame the boxes stand in is turned: this much of one LED across goes across in it, and this much goes down
  for (let i = 0, o = 0; i < N; i++, o += 4) { // a box is its left, right, top and bottom in that frame, in eighths of an LED
    const x = s.x[i] - 32, y = s.y[i] - 64, u = (x * a - y * b) >> 5, v = (y * a + x * b) >> 5;
    box[o] = u - 12, box[o + 1] = u + 12, box[o + 2] = v - 12, box[o + 3] = v + 12;
  }
  if (s.turn && !s.hold) s.hold = REST, s.cut = ALL, s.rest = 0;
  if (s.cut && !s.rest && (s.turn || (!fly && !(s.burst && s.hush)))) {
    join(s);
    if (!fly && s.burst) s.burst = 0, s.hush = 2 * REST; // and what a tap pulled apart is tied again once every dot has landed
  } else for (let i = N; i < s.made; i++) span(s, i, s.pair[i * 2], s.pair[i * 2 + 1]); // the boxes there are go along with what is in them
  on.fill(255);
  for (let i = s.made - 1, held = 0; i >= N; i--) { // a box is always made after the ones inside it, so the last goes on first
    if (s.burst && held & s.has[i]) continue; // and after a tap, until they are tied again, only the outermost ones are strung
    held |= s.has[i];
    const o = i * 4, l = box[o] * 32, r = box[o + 1] * 32 + 31, t = box[o + 2] * 32, m = box[o + 3] * 32 + 31;
    const top = max(0, 64 + under(t * a - r * b, 65536)), low = min(H - 1, 65 + under(m * a - l * b, 65536));
    for (let y = top; y <= low; y++) {
      const v = y - 64;
      let from = max(-32, -under(-l - v * b, a)), to = min(31, under(r + v * b, a));
      if (b) from = max(from, -under(v * a - t, b)), to = min(to, under(m - v * a, b));
      else if (v * a < t || v * a > m) continue;
      if (from <= to) on.fill(i, y * W + from + 32, y * W + to + 33);
    }
  }
  for (let i = 0; i < s.n; i++) { // a dot is one LED, and one that flies has a thread of five behind it, lying the way it goes most
    const w = s.thrown[i], p = s.who.indexOf(i), m = w || !flown(s, p) ? -1 : p, u = w ? (w === 1) - (w === 3) : m < 0 ? 0 : s.vx[m], v = w ? (w === 2) - (w === 4) : m < 0 ? 0 : s.vy[m];
    const dx = abs(u) > abs(v) ? sign(u) : 0, dy = dx ? 0 : sign(v);
    for (let q = 0, x = s.x[i], y = s.y[i]; q < (dx || dy ? 5 : 1) && x >= 0 && y >= 0 && x < W && y < H; q++, x -= dx, y -= dy) on[y * W + x] = 254;
  }
  const spare = max(0, -k[2]), few = ((spare * (128 + spare)) / 192) | 0, out = few & 255, more = s.burst ? 0 : max(0, k[2]), full = 1024 - more, fall = 176 - ((more * 60) >> 8); // over a whole plane the light is spread thinner and falls less from one end to the other
  const up = (k[0] * 683) >> 8; // how far K1 has every line up, in eighths of an LED
  for (let y = 0, at = 0; y < H; y++) for (let x = 0; x < W; x++, at++) {
    const i = on[at], u = (x - 32) * a - (y - 64) * b, v = (y - 64) * a + (x - 32) * b;
    let c = i === 254 ? 0xffffff : 0;
    if (i < 254) {
      const o = i * 4, w = box[o + 1] - box[o] + 1, h = box[o + 3] - box[o + 2] + 1, line = max(box[o + 2], flat[i] - up), wide = v >> 5 < line, area = (w * h) >> 6;
      const apart = s.burst || area >= 4096 ? 3 : area < 724 && s.lean < 80 ? 1 : 2, gap = 8 + apart + (few >> 8), p = wide ? v : u, m = p & ((1 << gap) - 1), edge = 256 + (more << apart) - m; // a thread every two, four or eight LEDs, never every two on the slant, and every eight after a tap
      if (m < 256 || edge > 0) {
        let lit = ((255 - (((wide ? ((u >> 5) - box[o]) * fall / w : ((v >> 5) - line) * fall / (box[o + 3] - line + 1))) | 0)) * full) >> 10; // the light comes in from the left or from the top
        if (m >= 256 && edge < 256) lit = (lit * edge) >> 8; // the thread gets thicker bit by bit
        if ((p >> gap) & 1) lit = (lit * (256 - out)) >> 8; // every other one is on its way out
        c = ink[(wide ? 0 : 256) + lit];
      }
    }
    display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  }
}
