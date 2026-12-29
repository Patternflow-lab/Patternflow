// ===== Patternflow pattern =====
// Title:   Nearest Pair
// Family:  nearestpair
// Idea:    There is nothing here but twenty-two white dots, all alike. The two that lie nearest one another are put in a box. The box now counts as one of them, and again the two nearest are put in a box, until nothing lies near enough any more. Every box has the same amount of light in it, so a small one burns and a large one is deep and dim. The wide ones are blue and the tall ones lime. Three pushes go round among the dots. A dot that has one flies straight on, comes back off the edge, and when it strikes another it stops dead and the other flies on. Nothing eases in or out: when another pair is the nearest, the boxes are other boxes in that same frame.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 781, sheet 783; joining the two nearest over and over is an old way to sort things into kinds (K. Florek and others, 1951; P. H. A. Sneath, 1957), and boxes in boxes round what is near is how a picture made by tracing rays finds what a ray can hit (S. Rubin and T. Whitted, 1980; B. Walter and others, 2008)
// Round:   783
// ===============================
// @matrix 64x128
// @knobs Ruler=-1..1, Reach=0..3, Fill=-1..1, Corner=0.1..1
// Buttons: K1 tap throws every dot straight out to the edge at once, and the next one throws them all back in
//
// Knob 1: the ruler that says which two are nearest. It opens in the middle, where across and down count the same. All the way down, across hardly counts: whatever lies on one level is near, and the panel is wide blue slabs. All the way up, down hardly counts, and it is tall lime towers
// Knob 2: how far apart two may lie and still go into one box. All the way down there are the dots, and a small box where two all but touch. It opens two thirds of the way up, where the groups lie side by side on black and now and then the whole panel falls into one. All the way up it is always one, box in box in box
// Knob 3: what a box is filled with. It opens in the middle, where a box is one plane of light. On the way down it is hollowed out, until all that is left is its edge, one LED thick and bright. On the way up rings are cut into it, one in the largest and then more and more, until every box is lines inside lines
// Knob 4: the corners. It opens all the way down, where they are square. On the way up they are cut off as far as the dots allow, halfway the boxes have eight sides, and all the way up they stand on their points, every one of them at 45 degrees
//
// Everything after this line is whole numbers, and firmware does the same sums. A knob is read as it stands in every frame and nothing follows it.
const W = 64, H = 128, N = 22, MOST = 2 * N - 1, PUSHES = 3, SLICE = 4000; // the dots, the most boxes there can be with the dots counted, how many pushes there are, and how often a dot can move on by one LED, in millionths of a second
const VX = [61, 104, 150], VY = [97, 83, 47], LED = 250; // how fast a dot with each push goes, LEDs a second, across and down, and what one LED comes to when that is added up once a slice
const RULE = [55, 118, 256, 556, 1207], REACH = [4, 10, 13, 22]; // K1's, what one LED across counts, 256 for one, and the same read backwards for one down, and K2's, how many may lie between two
const BAND = [1, 2, 4, 9, 40], RINGS = [12, 20, 36, 70, 128]; // K3's, how thick the edge of a hollow box is, and how close the rings lie, 256 for one to an LED
const WIDE = [0, 0, 0, 0, 4, 52, 0, 10, 104, 0, 26, 176, 0, 64, 245, 34, 134, 255, 125, 205, 255, 215, 240, 255, 255, 255, 255]; // from no light to all of it, for a box wider than it is tall
const TALL = [0, 0, 0, 12, 26, 0, 30, 58, 0, 62, 108, 0, 108, 172, 0, 176, 230, 0, 218, 250, 64, 240, 255, 170, 255, 255, 250]; // and for one that is taller
const LOW = [-256, 0, -256, 26], HIGH = [256, 768, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs, sign } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const doublings = (v) => { const e = 31 - Math.clz32(v); return e * 16 + (((v << 4) >> e) & 15); }; // how many times one has to be doubled to get there, 16 for one time
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const met = (s, i, x, y, n) => { for (let j = 0; j < n; j++) if (j !== i && abs(x - s.x[j]) < 3 && abs(y - s.y[j]) < 3) return j; return -1; }; // the dot that is there already
const edge = (x, y) => x < 1 || y < 1 || x > W - 2 || y > H - 2;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { x: ints(N), y: ints(N), thrown: ints(N), who: ints(PUSHES), vx: ints(PUSHES), vy: ints(PUSHES), ax: ints(PUSHES), ay: ints(PUSHES), k: ints(4), box: ints(MOST * 8), hue: ints(MOST), lit: ints(MOST), live: ints(N), ink: ints(512), fade: ints(W), on: new Uint8Array(W * H), tick: 0, out: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 256; i++) {
    const j = (i >> 5) * 3, f = i & 31;
    for (let z = 0; z < 3; z++) s.ink[i] = s.ink[i] * 256 + ((WIDE[j + z] * (32 - f) + WIDE[j + 3 + z] * f) >> 5), s.ink[256 + i] = s.ink[256 + i] * 256 + ((TALL[j + z] * (32 - f) + TALL[j + 3 + z] * f) >> 5);
  }
  for (let d = 0; d < W; d++) s.fade[d] = 150 + ((1170 / (9 + 2 * d)) | 0); // the light in a box lies a little thicker along its edge
  for (let i = 0; i < N; i++) for (let g = 0; g < 60; g++) {
    s.x[i] = 1 + roll(s, W - 2), s.y[i] = 1 + roll(s, H - 2);
    if (met(s, i, s.x[i], s.y[i], i) < 0) break;
  }
  for (let m = 0; m < PUSHES; m++) s.who[m] = m, s.vx[m] = roll(s, 2) ? VX[m] : -VX[m], s.vy[m] = roll(s, 2) ? VY[m] : -VY[m];
}
const push = (s, m, dx, dy) => { // the dot that has the push goes on by one LED, or strikes another and stops
  const i = s.who[m], x = s.x[i] + dx, y = s.y[i] + dy;
  if (s.thrown[i]) return;
  if (edge(x, y)) { if (dx) s.vx[m] = -s.vx[m]; else s.vy[m] = -s.vy[m]; return; }
  const j = met(s, i, x, y, N);
  if (j < 0) { s.x[i] = x, s.y[i] = y; return; }
  for (let q = 0; q < PUSHES; q++) if (s.who[q] === j) s.who[q] = i;
  s.who[m] = j;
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
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (; s.tick >= SLICE; s.tick -= SLICE) {
    for (let i = 0; i < N; i++) if (thrown[i]) {
      const w = thrown[i], u = x[i] + (w === 1 ? 1 : w === 3 ? -1 : 0), v = y[i] + (w === 2 ? 1 : w === 4 ? -1 : 0);
      if (edge(u, v) || met(s, i, u, v, N) >= 0) thrown[i] = 0; else x[i] = u, y[i] = v;
    }
    for (let m = 0; m < PUSHES; m++) {
      if ((s.ax[m] += abs(s.vx[m])) >= LED) s.ax[m] -= LED, push(s, m, sign(s.vx[m]), 0);
      if ((s.ay[m] += abs(s.vy[m])) >= LED) s.ay[m] -= LED, push(s, m, 0, sign(s.vy[m]));
    }
  }
}
const join = (s) => { // the two nearest go into one box, again and again. A box is its left, right, top and bottom, and then the same along the two slants
  const { box, live, k } = s, across = pick(RULE, (k[0] + 256) * 2), down = pick(RULE, (256 - k[0]) * 2), reach = pick(REACH, k[1]) * 256;
  for (let i = 0, o = 0; i < N; i++, o += 8) {
    const x = s.x[i], y = s.y[i];
    box[o] = x - 1, box[o + 1] = x + 1, box[o + 2] = y - 1, box[o + 3] = y + 1, box[o + 4] = x + y - 2, box[o + 5] = x + y + 2, box[o + 6] = x - y - 2, box[o + 7] = x - y + 2;
    live[i] = o;
  }
  let n = N;
  for (let left = N; left > 1; left--) {
    let best = reach + 1, one = 0, two = 0;
    for (let i = 1; i < left; i++) for (let j = 0, a = live[i]; j < i; j++) {
      const b = live[j], u = max(0, box[a] - box[b + 1] - 1, box[b] - box[a + 1] - 1), v = max(0, box[a + 2] - box[b + 3] - 1, box[b + 2] - box[a + 3] - 1), far = across * u + down * v;
      if (far < best) best = far, one = i, two = j;
    }
    if (!one) break;
    const a = live[one], b = live[two], o = n++ * 8;
    for (let z = 0; z < 8; z += 2) box[o + z] = min(box[a + z], box[b + z]), box[o + z + 1] = max(box[a + z + 1], box[b + z + 1]);
    live[two] = o, live[one] = live[left - 1];
  }
  return n;
};
export function draw(display, params) {
  const s = params.st, { box, hue, lit, on, k, ink, fade } = s, n = join(s);
  const cut = (((k[3] - 26) * 512) / 230) | 0, square = min(cut, 256), slant = max(0, cut - 256), hollow = k[2] < 0 ? pick(BAND, (k[2] + 256) * 4) : W, rings = k[2] > 0 ? pick(RINGS, k[2] * 4) : 0;
  on.fill(255);
  for (let i = n - 1; i >= 0; i--) { // a box is always made after the ones inside it, so the last goes on first
    const o = i * 8, l = box[o], r = box[o + 1], t = box[o + 2], b = box[o + 3], w = r - l + 1, h = b - t + 1, thick = i < N ? W : hollow, deep = (thick * 362) >> 8;
    let p = box[o + 4], q = box[o + 5], u = box[o + 6], v = box[o + 7];
    lit[i] = clip(255 - (((doublings(min(w * h, max(1, 2 * thick * (w + h - 2 * thick) + (2 * thick >= min(w, h) ? w * h : 0)))) - (rings >> 3) - 50) * 19) >> 4), 44, 255); // the same light in every box, whatever there is of it to light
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
      if (((d * rings) >> 8) & 1) v >>= 3;
    }
    const c = ink[hue[i] + v];
    display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  }
}
