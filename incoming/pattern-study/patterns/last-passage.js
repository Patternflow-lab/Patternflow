// ===== Patternflow pattern =====
// Title:   Last Passage
// Family:  last-passage
// Idea:    A string runs from the top of the panel to the bottom and sways from
//          side to side. It is not drawn. An LED shows how long ago the string
//          last went over it, and which way it was going. What it has only just
//          left is pale. Then the colour comes, orange and red where it went to
//          the right, mint and teal where it went to the left, and in five
//          seconds half of that is gone. So the string is wherever the pale
//          edge is, and behind it lie the places where it turned back before,
//          the newer over the older. About twice in a second a shutter runs
//          down the panel. What the string sweeps behind it gets no light, and
//          so the sweeps are cut along the lines where the string was. Every
//          three to six seconds something plucks it, and a bulge runs out to
//          both ends and back.
//          (The last passage time of a moving point, and the partials of a
//          string whose ends are free to slide. Both from memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 828, sheet 830
// Round:   830
// ===============================
// @matrix 64x128
// @knobs Ripple=-1..1, Shutter=0..4, Steps=0..1, Pin=0.06..1
// Buttons: K2 tap plucks the string halfway down. From the frame it is pressed it swells toward the emptier side, and the bulge parts in two and runs to both ends. For half a second the light does not wait for the shutter, so the bulge is lit whole. A tap within a second and a half of the last one plucks it less
//
// Knob 1: Ripple. How much the string bends. Down here it is as straight as a bar, and it swings about one point and paints a fan to either side of it. It opens halfway up, with a slow bend or two. Up here it goes across the panel three or four times on its way down, and the fans have become tongues that reach in from both sides
// Knob 2: Shutter. How long the light is kept from the panel, twice in a second. Down here never, and what the string sweeps is one piece. It opens halfway up, where dark gaps cut it into leaves. Up here little gets through, and of every sweep a few bright strokes are left
// Knob 3: Steps. How far the string is broken into steps. It opens down here, where it is whole. On the way up it parts in eight places, the lengths straighten and slide apart, and each leans the other way from the next, farther with every click. Up here they all but lie down and the panel is a stack of zigzags
// Knob 4: Pin. How tightly the string is held in three places. It opens down here, where it hangs free. On the way up it is drawn to a pin at the right edge, and then to one above and one below it at the left edge, and up here it can only swing between them, and the sweeps are spindles with a narrow neck at each

const W = 64, H = 128, MODES = 6, PAST = 256, BINS = 512; // the string is a sum of so many partials. So many moments are kept, 32 to a second, and light is so many steps old, 64 to a second
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const SWAY = [17448304, 22817013, 46976204, 65766686, 83214991, 99321118], FAR = [1664, 2944, 1408, 896, 576, 448]; // how fast each partial sways, 2^32 to a round in a tick, and how far, 64 to an LED. The first moves all of the string alike and the second tips it
const BENT = [[3600, 1100, -1600], [5400, -1700, -1700], [0, 9800, -3400], [0, 2500, 7100], [0, 2000, 6000], [0, 500, 4500]]; // how much of each partial there is with K1 down, and what K1 and its square add, 4096 to one
const SPRING = [36, 40, 150, 340, 620, 980], DRAG = [500, 560, 600, 660, 740, 820]; // a pluck rings faster than the string sways. How hard each partial is pulled back and how much it loses in a tick, 4096 to one
const BUMP = [1230, 2370, 2050, 1500, 900, 500], PULL = [5, 13, 21, 28, 32, 33, 32, 28, 24, 18, 13, 9]; // how much of each partial there is in a bulge, 4096 to an LED, and how it is pulled out tick by tick, 256 to all of it
const WAIT = [96, 96], ENDS = [6554, 52429], STRONG = [20, 16]; // how long until it is plucked again, at least and up to so much more, how far down the string, 65536 to all of it, and by how many LEDs
const CALM = 48, TAP = 60; // how long before a tap counts in full, and by how many LEDs it plucks
const PER = 896, SHUT = [360, -320, 560]; // the shutter opens anew every so often, 2048 to a second, and for so much of that K2, its square and its cube keep it shut
const ROLL = 3; // and it runs down the panel. Every row sees it so much later than the one above
const HELD = 16; // after a tap a light of its own stays on for so many ticks, so that what the string sweeps then is lit whole
const FADE = [216, 13108, 400], EMBER = 520; // how fast the light goes, and the pale edge, and the embers, 65536 to a halving. And how much there is of those
const REST = [3, 13]; // K1 also gives it a bend to sway about, so many half waves of it from top to bottom, and so many LEDs to either side
const CUTS = [0, 12, 30, 41, 62, 73, 92, 106, 128], SLIDE = [10, -13, 14, -10, 13, -14, 11, -10]; // where K3 breaks the string, and how many LEDs each length of it slides to the right
const LEAN = [64, -64, 64, -64, 64, -64, 64, -64]; // and how far it leans, 64 to an LED in every row
const PIN = [[-30, 22], [30, 65], [-28, 108]], HOLD = 22; // where K4 holds it in the end, in LEDs to the right of the middle and down from the top, and how far up and down from there that is felt
const NIGHT = 0x080a24;
const INK = [[NIGHT, 0x083664, 0x0e96a0, 0x82e6be, 0xf5ffe1], [NIGHT, 0x5c0c48, 0xe02c46, 0xff9654, 0xfff0cd]]; // where it went to the left, and where it went to the right

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    two: new Int32Array(257), ink: [new Uint32Array(BINS), new Uint32Array(BINS)], phi: new Int16Array(H * MODES), pin: new Int32Array(H), free: new Int32Array(H), seen: [-1, -1, -1],
    at: new Uint32Array(MODES), far: new Int32Array(MODES), x: new Int32Array(MODES), go: new Int32Array(MODES), push: new Int32Array(MODES), pull: 0,
    raw: new Int16Array(PAST * MODES), bent: new Int16Array(PAST * MODES), lit: new Int16Array(PAST), held: 0, head: 0, late: 0, beat: 0, next: 90, calm: CALM,
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let i = 0; i < BINS; i++) { // the colour of light so old
    const v = min(4095, (two(s, -i * FADE[1]) * 1250 + two(s, -i * FADE[0]) * (2846 - EMBER) + two(s, -i * FADE[2]) * EMBER) >> 14);
    for (let d = 0; d < 2; d++) s.ink[d][i] = mix(INK[d][v >> 10], INK[d][(v >> 10) + 1], (v & 1023) >> 2);
  }
  for (let i = 0; i < MODES; i++) s.at[i] = deal(s, 65536) * 65536, s.far[i] = (FAR[i] * (768 + deal(s, 512))) >> 10;
  for (let i = 0; i < PAST; i++) tick(s);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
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
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => ((a >>> n) & 255) + (((((b >>> n) & 255) - ((a >>> n) & 255)) * f) >> 8);
  return m(16) * 65536 + m(8) * 256 + m(0);
}

function pluck(s, at, size) { // at from 0 to 65536 down the string, and size in LEDs to the right
  for (let m = 0; m < MODES; m++) s.push[m] = ((BUMP[m] * cosine(m * (at >> 1))) >> 14) * size;
  s.pull = PULL.length;
}
function ripple(s) { // K1, and it is ahead of the hand on the way up to the middle, since a nearly straight string shows a bend less
  const k = s.k[0] >> 4, d = max(0, 2048 - k);
  return k + (((((k * d) >> 12) * d) >> 12) * 282 >> 6);
}
function bend(s, i) { // what K1 makes of one moment of the string
  const k1 = ripple(s), sq = (k1 * k1) >> 12;
  for (let m = 0; m < MODES; m++) s.bent[i * MODES + m] = (s.raw[i * MODES + m] * (BENT[m][0] + ((BENT[m][1] * k1 + BENT[m][2] * sq) >> 12))) >> 12;
}
function rows(s) { // where along the string each row of the panel looks, what it sways about there, and how freely, 4096 to all of it. The knobs work on all of the past at once, so nothing has to wait for the string
  const quick = (k) => (k * (8192 - k)) >> 12, k1 = quick(ripple(s)), k3 = s.k[2] >> 4, k4 = s.k[3] >> 4; // most in the first clicks
  const flat = quick(k3), lean = (k3 * (4096 + ((k3 * ((k3 * 4096) >> 12)) >> 12))) >> 12, far = (k4 * (1434 + ((k4 * 2662) >> 12))) >> 12; // the lengths straighten and part first, and lean over by about as much with every click, all the way up
  const firm = [k4, quick(quick(k4)), k4].map((k) => (k * 29) >> 5), drawn = [far, quick(quick(k4)), far]; // the pin in the middle takes hold first, and the other two go on to the end
  for (let y = 0, c = 0; y < H; y++) {
    if (y >= CUTS[c + 1]) c++;
    const at = y * 256 + 128, mid = (CUTS[c] + CUTS[c + 1]) * 128, to = at + (((mid - at) * flat) >> 12);
    let held = 0, by = 0;
    PIN.forEach(([x, d], i) => { const h = 4096 - div(abs(to - d * 256) * 16, HOLD); if (h > 0) held = (h * firm[i]) >> 12, by = x * drawn[i]; });
    const rest = (((cosine(REST[0] * to) * REST[1]) >> 8) * k1) >> 12;
    s.free[y] = 4096 - held;
    s.pin[y] = (((by >> 6) * held + rest * s.free[y]) >> 12) + ((SLIDE[c] * flat) >> 6) + (((((at - mid) * LEAN[c]) >> 8) * lean) >> 12);
    for (let m = 0; m < MODES; m++) s.phi[y * MODES + m] = cosine(m * to) >> 2;
  }
}
function shutter(s) { // in every round it takes so long to open, and from then on it is open until there
  const k2 = s.k[1] >> 4, shut = (k2 * (SHUT[0] + ((k2 * (SHUT[1] + ((k2 * SHUT[2]) >> 12))) >> 12))) >> 12;
  return [max(1, (shut * 3) >> 3), PER - shut];
}
function tick(s) { // the moment that is written down is the next one, and the picture is on its way there
  if (--s.next <= 0) { const at = ENDS[0] + deal(s, ENDS[1]), side = deal(s, 2) ? 1 : -1; pluck(s, at, side * (STRONG[0] + deal(s, STRONG[1]))), s.next = WAIT[0] + deal(s, WAIT[1]); }
  s.head = (s.head + 1) & (PAST - 1), s.calm = min(CALM, s.calm + 1);
  const i = (s.head + 1) & (PAST - 1);
  s.lit[i] = min(256, s.held * 64, (HELD + 1 - s.held) * 128), s.beat = (s.beat + 64) % PER; // it comes on in two ticks and goes in four
  if (s.held) s.held--;
  for (let m = 0; m < MODES; m++) {
    s.at[m] = (s.at[m] + SWAY[m]) >>> 0;
    s.go[m] -= ((s.x[m] * SPRING[m]) >> 12) + ((s.go[m] * DRAG[m]) >> 12);
    s.x[m] += s.go[m] + (s.pull ? (s.push[m] * PULL[PULL.length - s.pull]) >> 8 : 0);
    s.raw[i * MODES + m] = ((s.far[m] * sine(s.at[m] >>> 16)) >> 14) + (s.x[m] >> 6);
  }
  if (s.pull) s.pull--;
  bend(s, i);
}
function where(s, i, y) { // how far right of the middle the string was at one moment, 64 to an LED
  const p = i * MODES, f = y * MODES;
  let x = 0;
  for (let m = 0; m < MODES; m++) x += s.bent[p + m] * s.phi[f + m];
  return s.pin[y] + (((x >> 12) * s.free[y]) >> 12);
}
function here(s, y) { // and where it is
  const a = where(s, s.head, y);
  return a + (((where(s, (s.head + 1) & (PAST - 1), y) - a) * s.late) >> 5);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  const bent = s.k[0] !== s.seen[0];
  if (bent || s.k[2] !== s.seen[1] || s.k[3] !== s.seen[2]) s.seen[0] = s.k[0], s.seen[1] = s.k[2], s.seen[2] = s.k[3], rows(s);
  if (input && input.btnPressed && input.btnPressed[1]) pluck(s, 32768, div((where(s, s.head, H >> 1) > 0 ? -TAP : TAP) * s.calm, CALM)), s.calm = 0, s.held = HELD;
  for (s.late += t; s.late >= 32; s.late -= 32) tick(s);
  if (bent) for (let i = 0; i < PAST; i++) bend(s, i);
}

function moments(s) { // the ones to look at: the last quarter of a second moment by moment, and then every second one, and after a second and a half every fourth, and all there are where a tap was lit. For each, which it is, how long ago it was, 2048 to a second, and how much light the tap gave
  const list = [], at = (a) => (s.head - a) & (PAST - 1);
  for (let a = 0; a < PAST - 2;) {
    list.push([at(a), s.late * 2 + a * 64, s.lit[at(a)]]);
    const every = a < 8 ? 1 : a < 48 ? 2 : 4;
    do a++; while (at(a) & (every - 1) && !s.lit[at(a)] && !s.lit[at(a - 1)]);
  }
  return list;
}

// Row by row, back through the past. Where the string is now it has been most lately, and as it is followed back it
// comes to LEDs on the left or on the right that it has not come to yet. Each of them is met once, and the first
// time it is met is the last time the string went over it. When the whole row has been met the rest of the past does
// not matter.
export function draw(display, params) {
  const s = params.st, { ink } = s, col = new Uint32Array(W), light = new Int32Array(PER * 2), list = moments(s);
  const [rise, open] = shutter(s), all = open - (rise >> 1);
  for (let q = 0; q < PER; q++) light[q] = q < rise ? div(q * q, rise * 2) : q < open ? q - (rise >> 1) : all, light[q + PER] = light[q] + all; // how much light has come through the shutter until then
  const glow = s.lit[(s.head + 1) & (PAST - 1)], shine = s.lit[s.head] + (((glow - s.lit[s.head]) * s.late) >> 5); // how much light a tap gives now
  for (let y = 0; y < H; y++) {
    const now = W * 32 + here(s, y), own = now >> 6, part = now & 63, first = s.beat + s.late * 2 + PER * 32 - y * ROLL, q = (first - 8) % PER; // where in its round the shutter is now
    let lo = now, hi = now, px = now, old = 0, was = shine; // it has covered all from lo to hi
    if (own >= 0 && own < W) col[own] = mix(NIGHT, ink[0][0], min(256, max(shine, (light[q + 16] - light[q]) * 16)));
    const sweep = (from, end, x, age, then) => { // the LEDs it went over from one moment to the next, from px to x and back in time
      const way = abs(px - x), per = div((age - old) * 256, way), more = div((then - was) * 256, way), wide = clip(per >> 2, 16, PER), one = div(65536, wide), full = ink[x < px ? 1 : 0];
      for (let c = from; c < end; c++) {
        const u = abs(px - c * 64 - 32), a = old * 256 + u * per; // 256 to a 2048th of a second
        col[c] = full[a >> 13];
        if (open === PER) continue; // the shutter goes by when the light fell, so the gaps stay where they are. While the string crosses an LED it may open and close. From six seconds on they fill up again, since where the string never was there is no line to cut along
        const q = (((first - (wide >> 1)) * 256 - a) >> 8) % PER;
        col[c] = mix(NIGHT, col[c], min(256, max((a >> 12) - 768, was + ((u * more) >> 8), ((light[q + wide] - light[q]) * one) >> 8)));
      }
    };
    for (const [i, age, then] of list) {
      const x = W * 32 + where(s, i, y);
      if (x < lo) { // it came from the left
        const from = max(0, (x + 31) >> 6), end = min(W, (lo + 31) >> 6);
        if (from < end) sweep(from, end, x, age, then);
        lo = x;
      } else if (x > hi) {
        const from = max(0, (hi + 31) >> 6), end = min(W, (x + 32) >> 6);
        if (from < end) sweep(from, end, x, age, then);
        hi = x;
      }
      px = x, old = age, was = then;
      if (lo <= 32 && hi >= W * 64 - 32) break;
    }
    for (let c = 0, end = min(W, (lo + 31) >> 6); c < end; c++) col[c] = ink[1][BINS - 1]; // where it has not been for eight seconds, it is still on the side it went to
    for (let c = max(0, (hi + 32) >> 6); c < W; c++) col[c] = ink[0][BINS - 1];
    if (own >= 0 && own < W) { // the string stands somewhere within an LED, and that one takes some of both sides
      if (part < 32 && own > 0) col[own] = mix(col[own], col[own - 1], part * 4);
      if (part >= 32 && own < W - 1) col[own] = mix(col[own], col[own + 1], 256 - part * 4);
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, col[x] >>> 16, (col[x] >> 8) & 255, col[x] & 255);
  }
}
