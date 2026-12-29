// ===== Patternflow pattern =====
// Title:   Nearest Pair
// Family:  nearestpair
// Idea:    There is nothing here but twenty-two white dots, all alike. The two that lie nearest one another are put in a box. The box now counts as one of them, and again the two nearest are put in a box, eighteen times over. The wide ones are violet and the tall ones mustard, and the more of the panel a box lights, the dimmer it is. Three pushes go round among the dots. A dot that has one flies straight on and pulls the boxes it is in along with it, comes back off the edge, and when it strikes another it stops dead and the other flies on. In that same frame every box these two were in comes apart, and what is left loose is put in boxes again.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 781, sheet 783; joining the two nearest over and over is an old way to sort things into kinds (K. Florek and others, 1951; P. H. A. Sneath, 1957), and boxes in boxes round what is near is how a picture made by tracing rays finds what a ray can hit (S. Rubin and T. Whitted, 1980; B. Walter and others, 2008)
// Round:   783
// ===============================
// @matrix 64x128
// @knobs Ruler=-1..1, Join=0..3, Fill=-1..1, Corner=0.1..1
// Buttons: K1 tap throws every dot straight out to the edge at once, and the next one throws them all back in
//
// Knob 1: wide or tall. It opens in the middle, where the boxes are both. To the left, dots on one level count as near and the panel is wide violet slabs, and to the right dots above one another do and it is tall mustard towers
// Knob 2: how many boxes there are. All the way to the left there are three small ones among the dots. To the right there is one more and then one more, each round what is nearest by then. It opens at eighteen, two thirds of the way, and all the way to the right it is twenty-one and everything is in one
// Knob 3: how full a box is. All the way to the left it is a bright line one LED thick. To the right the line grows inwards, it opens where the small boxes are full and the large ones are frames, and all the way to the right every box is full and brighter
// Knob 4: the corners. It opens all the way to the left, where they are square. To the right they are cut off, halfway the boxes have eight sides, and all the way to the right they stand on their points
//
// Everything after this line is whole numbers, and firmware does the same sums. A knob is read as it stands in every frame and nothing follows it.
const W = 64, H = 128, N = 22, MOST = 2 * N - 1, PUSHES = 3, ALL = (1 << N) - 1; // the dots, the most boxes there can be with the dots counted, how many pushes there are, and every dot, a bit for each
const SLICE = 4000, REST = 42; // how often a dot can move on by one LED, in millionths of a second, and how many of those the boxes hold before a strike can take them apart again
const VX = [61, 104, 150], VY = [97, 83, 47], LED = 250; // how fast a dot with each push goes, LEDs a second, across and down, and what one LED comes to when that is added up once a slice
const RULE = [6, 150, 256, 430, 1024], JOIN = [3, 12, 18, 21]; // K1's, what one LED across counts, 256 for one, and the same read backwards for one down, and K2's, how many boxes there are
const BAND = [1, 4, 9, 13, 33], OPEN = 9, CUT = [0, 200, 320, 420, 512]; // K3's, how thick a box is from its edge inwards, where 33 is all of it, and what it is at the opening. And K4's, how far the corners are cut: at 256 they reach the dots, and from there on the straight sides go too
const WIDE = [0, 0, 0, 18, 0, 45, 36, 0, 90, 59, 0, 139, 83, 0, 188, 106, 2, 235, 134, 41, 242, 162, 81, 248, 190, 120, 255]; // from no light to all of it, for a box wider than it is tall
const TALL = [0, 0, 0, 16, 12, 0, 32, 23, 0, 60, 44, 0, 89, 66, 0, 118, 88, 1, 161, 129, 14, 205, 171, 27, 248, 212, 40]; // and for one that is taller
const LOW = [-256, 0, -256, 26], HIGH = [256, 768, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs, sign } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const doublings = (v) => { const e = 31 - Math.clz32(v); return e * 16 + (((v << 4) >> e) & 15); }; // how many times one has to be doubled to get there, 16 for one time
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const met = (s, i, x, y, n) => { for (let j = 0; j < n; j++) if (j !== i && abs(x - s.x[j]) < 3 && abs(y - s.y[j]) < 3) return j; return -1; }; // the dot that is there already
const edge = (x, y) => x < 1 || y < 1 || x > W - 2 || y > H - 2;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { x: ints(N), y: ints(N), thrown: ints(N), who: ints(PUSHES), vx: ints(PUSHES), vy: ints(PUSHES), ax: ints(PUSHES), ay: ints(PUSHES), k: ints(4), box: ints(MOST * 8), hue: ints(MOST), lit: ints(MOST), live: ints(N), pair: ints(MOST * 2), to: ints(MOST), has: ints(MOST), made: N, cut: ALL, rest: 0, turn: 0, hold: 0, across: 0, down: 0, loose: 0, ink: ints(512), fade: ints(W), on: new Uint8Array(W * H), tick: 0, out: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 256; i++) {
    const j = (i >> 5) * 3, f = i & 31;
    for (let z = 0; z < 3; z++) s.ink[i] = s.ink[i] * 256 + ((WIDE[j + z] * (32 - f) + WIDE[j + 3 + z] * f) >> 5), s.ink[256 + i] = s.ink[256 + i] * 256 + ((TALL[j + z] * (32 - f) + TALL[j + 3 + z] * f) >> 5);
  }
  for (let d = 0; d < W; d++) s.fade[d] = 150 + ((1170 / (9 + 2 * d)) | 0); // the light in a box lies a little thicker along its edge
  for (let i = 0; i < N; i++) for (let g = 0; g < 60; g++) {
    s.x[i] = 1 + roll(s, W - 2), s.y[i] = 1 + roll(s, H - 2);
    if (met(s, i, s.x[i], s.y[i], i) < 0) break;
  }
  for (let i = 0; i < N; i++) s.has[i] = 1 << i;
  for (let m = 0; m < PUSHES; m++) s.who[m] = m, s.vx[m] = roll(s, 2) ? VX[m] : -VX[m], s.vy[m] = roll(s, 2) ? VY[m] : -VY[m];
}
const push = (s, m, dx, dy) => { // the dot that has the push goes on by one LED, or strikes another and stops
  const i = s.who[m], x = s.x[i] + dx, y = s.y[i] + dy;
  if (s.thrown[i]) return;
  if (edge(x, y)) { if (dx) s.vx[m] = -s.vx[m]; else s.vy[m] = -s.vy[m]; return; }
  const j = met(s, i, x, y, N);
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
    s.out = s.out ? 0 : 1;
    for (let i = 0; i < N; i++) {
      const u = 2 * x[i] - W + 1, v = 2 * y[i] - H + 1, way = 2 * abs(u) > abs(v) ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 4; // the edge it is nearest to
      thrown[i] = s.out ? way : ((way + 1) & 3) + 1;
    }
  }
  const across = pick(RULE, (s.k[0] + 256) * 2), down = pick(RULE, (256 - s.k[0]) * 2), loose = N - pick(JOIN, s.k[1]);
  if (across !== s.across || loose !== s.loose) s.across = across, s.down = down, s.loose = loose, s.turn = 1;
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (; s.tick >= SLICE; s.tick -= SLICE) {
    if (s.rest) s.rest--;
    if (s.hold) s.hold--;
    for (let i = 0; i < N; i++) if (thrown[i]) {
      const w = thrown[i], u = x[i] + (w === 1 ? 1 : w === 3 ? -1 : 0), v = y[i] + (w === 2 ? 1 : w === 4 ? -1 : 0);
      if (edge(u, v) || met(s, i, u, v, N) >= 0) { thrown[i] = 0; if (!thrown.some((q) => q)) s.cut = ALL; } else x[i] = u, y[i] = v;
    }
    for (let m = 0; m < PUSHES; m++) {
      if ((s.ax[m] += abs(s.vx[m])) >= LED) s.ax[m] -= LED, push(s, m, sign(s.vx[m]), 0);
      if ((s.ay[m] += abs(s.vy[m])) >= LED) s.ay[m] -= LED, push(s, m, 0, sign(s.vy[m]));
    }
  }
}
const span = (s, n, a, b) => { const { box } = s; for (let z = 0; z < 8; z++) box[n * 8 + z] = (z & 1 ? max : min)(box[a * 8 + z], box[b * 8 + z]); }; // the box round two others
const join = (s) => { // the boxes that came apart are gone, and of what is left the two nearest go into one box, until there are as many as K2 says
  const { box, live, pair, has, to, across, down } = s, last = s.made, whole = min(256, abs(s.k[0]) * 2); // near is how much lies between two, and towards the ends of K1 also how far it is round both
  let left = 0, held = 0; // how many lie loose, and the dots that are in a box already, from the last one made back
  s.made = N;
  for (let i = N; i < last; i++) if (!(has[i] & s.cut)) { // a box none of them is in stays as it is
    const n = to[i] = s.made++, a = pair[i * 2], b = pair[i * 2 + 1];
    pair[n * 2] = a < N ? a : to[a], pair[n * 2 + 1] = b < N ? b : to[b], has[n] = has[i], span(s, n, pair[n * 2], pair[n * 2 + 1]);
  }
  for (let i = s.made - 1; i >= 0; i--) if (!(held & has[i])) live[left++] = i, held |= has[i];
  s.cut = 0, s.turn = 0, s.rest = REST;
  for (; left > s.loose; left--) {
    let best = 1 << 30, one = 0, two = 0;
    for (let i = 1; i < left; i++) for (let j = 0, p = live[i] * 8; j < i; j++) {
      const q = live[j] * 8, x = max(box[p], box[q]) - min(box[p + 1], box[q + 1]) - 1, y = max(box[p + 2], box[q + 2]) - min(box[p + 3], box[q + 3]) - 1;
      const w = max(box[p + 1], box[q + 1]) - min(box[p], box[q]), h = max(box[p + 3], box[q + 3]) - min(box[p + 2], box[q + 2]);
      const far = across * (max(0, x) * 256 + w * whole) + down * (max(0, y) * 256 + h * whole);
      if (far < best) best = far, one = i, two = j;
    }
    const n = s.made++, a = pair[n * 2] = live[one], b = pair[n * 2 + 1] = live[two];
    has[n] = has[a] | has[b], span(s, n, a, b), live[two] = n, live[one] = live[left - 1];
  }
};
export function draw(display, params) {
  const s = params.st, { box, hue, lit, on, k, ink, fade } = s;
  for (let i = 0, o = 0; i < N; i++, o += 8) { // a box is its left, right, top and bottom, and then the same along the two slants
    const x = s.x[i], y = s.y[i];
    box[o] = x - 1, box[o + 1] = x + 1, box[o + 2] = y - 1, box[o + 3] = y + 1, box[o + 4] = x + y - 2, box[o + 5] = x + y + 2, box[o + 6] = x - y - 2, box[o + 7] = x - y + 2;
  }
  if (s.turn && !s.hold) s.hold = REST, s.cut = ALL, s.rest = 0;
  if (s.cut && !s.rest && (s.turn || !s.thrown.some((q) => q))) join(s);
  else for (let i = N; i < s.made; i++) span(s, i, s.pair[i * 2], s.pair[i * 2 + 1]); // the boxes there are go along with what is in them
  const n = s.made, cut = pick(CUT, (((k[3] - 26) * 1024) / 230) | 0), square = min(cut, 256), slant = max(0, cut - 256), hollow = pick(BAND, (k[2] + 256) * 2), dim = 192 - max(0, k[2] >> 2);
  on.fill(255);
  for (let i = n - 1; i >= 0; i--) { // a box is always made after the ones inside it, so the last goes on first
    const o = i * 8, l = box[o], r = box[o + 1], t = box[o + 2], b = box[o + 3], w = r - l + 1, h = b - t + 1, thick = i < N ? W : hollow, deep = (thick * 362) >> 8, bar = min(thick, OPEN);
    let p = box[o + 4], q = box[o + 5], u = box[o + 6], v = box[o + 7];
    lit[i] = clip(255 - (((doublings(2 * bar < min(w, h) ? 2 * bar * (w + h - 2 * bar) : w * h) - 50) * dim) >> 8), 44, 255); // the more LEDs a box lights, the dimmer they are, and past the opening K3 only adds light
    hue[i] = w >= h ? 0 : 256;
    const x0 = l + ((((p + u) >> 1) - l) * slant >> 8), x1 = r + ((((q + v + 1) >> 1) - r) * slant >> 8), y0 = t + ((((p - v) >> 1) - t) * slant >> 8), y1 = b + ((((q - u + 1) >> 1) - b) * slant >> 8);
    p = l + t + ((p - l - t) * square >> 8), q = r + b - ((r + b - q) * square >> 8), u = l - b + ((u - l + b) * square >> 8), v = r - t - ((r - t - v) * square >> 8);
    box[o] = x0, box[o + 1] = x1, box[o + 2] = y0, box[o + 3] = y1, box[o + 4] = p, box[o + 5] = q, box[o + 6] = u, box[o + 7] = v;
    for (let y = max(0, y0), end = min(H - 1, y1); y <= end; y++) {
      const from = max(0, x0, p - y, u + y), to = min(W - 1, x1, q - y, v + y);
      if (from > to) continue;
      let a = to + 1, z = to;
      if (y - y0 >= thick && y1 - y >= thick) {
        const c = max(from, x0 + thick, p + deep - y, u + deep + y), e = min(to, x1 - thick, q - deep - y, v - deep + y);
        if (c <= e) a = c, z = e;
      }
      if (from < a) on.fill(i, y * W + from, y * W + a);
      if (z < to) on.fill(i, y * W + z + 1, y * W + to + 1);
    }
  }
  for (let y = 0, at = 0; y < H; y++) for (let x = 0; x < W; x++, at++) {
    const i = on[at];
    if (i === 255) { display.setPixel(x, y, 0, 0, 0); continue; }
    let v = lit[i];
    if (i >= N) { // how far in from the edge
      const o = i * 8, e = min(x + y - box[o + 4], box[o + 5] - x - y, x - y - box[o + 6], box[o + 7] - x + y), d = max(0, min(x - box[o], box[o + 1] - x, y - box[o + 2], box[o + 3] - y, (e * 181) >> 8));
      v = min(255, (v * fade[d]) >> 8);
    }
    const c = i < N ? 0xffffff : ink[hue[i] + v];
    display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  }
}
