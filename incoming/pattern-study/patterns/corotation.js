// ===== Patternflow pattern =====
// Title:   Corotation
// Family:  corotation
// Idea:    Two sheets of light run past each other along a black gap, one up
//          and one down, and the further from the gap the faster. Something
//          that is never drawn goes slowly along the gap. Whatever passes it
//          is pulled out of its line and swings in and out from then on. Each
//          strand swings at its own pace, so a little way on they run into one
//          another, and where they crowd they burn white. The light races
//          through those crests, and the crests stand where they are.
//          (The waves a small moon leaves on both edges of a gap in a ring.
//          What circles as fast as the moon does is said to be in corotation
//          with it. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 801, sheet 803
// Round:   803
// ===============================
// @matrix 64x128
// @knobs Wind=-1..1, Heft=0..4, Crowd=0..1, Sparse=0.06..1
// Buttons: K2 tap pushes the two sheets apart at one spot, and the push runs off along the gap both ways
//
// Knob 1: Wind. How often a strand swings on its way. Down here once, in one wide bend that all but closes the gap, up there so often and so tightly that the crests stand in a narrow fan
// Knob 2: Heft. How heavy the unseen thing is. At nothing there is no gap and the two sheets run edge to edge, up there it holds them wide apart and throws them far
// Knob 3: Crowd. How close behind one another such things come. Down here one is on the panel at a time, up there they come in a row and both edges are teeth
// Knob 4: Sparse. How little of the light there is. Down here both sheets glow from end to end, up there it has drawn together into a few long tongues with nothing between them
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const N = 141, APART = 128; // how many strands a sheet is laid out with, and how far apart they lie, 256 to an LED. The light lies between one and the next
const WIDE = [7, 9]; // how many strands a patch is wide, and how many more it may be
const GRAINS = 1024; // how many grains there are to a strand before it starts over
const TURN = 160, WAVE = 2048; // a swing is so many entries of the table, and it holds so many
const RATE = 96; // how many grains go by in a thousandth of a second, 65536 to one. The same everywhere, for where the sheet is faster the grains are longer
const LONG = 180, STILL = 6; // how long a grain is, 256 to an LED for each LED it is away from the gap, and how many LEDs are added to that
const BREATH = 11, DEEP = 90; // how fast the pull comes and goes, 65536 to a turn in a thousandth of a second, and how much of it, 256 to all
const BEGIN = 14; // how many LEDs it takes until a strand feels all of the pull
const FAR = 170, NEAR = 34; // how many LEDs lie between two unseen things with K3 down and with K3 up
const GO = [620, 440]; // how fast the unseen thing goes up the panel, 65536 to an LED in a thousandth of a second, and how much of that comes and goes
const LEAN = [70, 80], ASIDE = 7; // how the gap leans, 256 to an LED sideways for each LED down, how far that sways, and how many LEDs the whole of it goes to either side
const FARTHER = 1800; // the slower a strand swings the farther it swings, 4096 to all of it
const PUSH = 2400, RUN = 45, BUMP = 22, RISE = 200, LAST = 1300; // how far a tap pushes the edges, 256 to an LED, how many LEDs a second that runs, how many LEDs it is long either way, in how many thousandths of a second it swells and after how many it is over
const INK = [ // what the two sheets look like from dark to where they crowd, 1024 to all of it
  [[0, 0, 0, 0], [240, 0, 20, 40], [450, 0, 112, 100], [640, 50, 206, 140], [800, 176, 250, 180], [900, 242, 255, 226], [1024, 254, 255, 250]],
  [[0, 0, 0, 0], [240, 36, 14, 2], [450, 188, 100, 4], [640, 255, 186, 36], [800, 255, 234, 136], [900, 255, 252, 226], [1024, 255, 255, 250]],
];

const half = (t) => { const p = (t * (4096 - t)) >> 12; return div(65536 * p, 20480 - 4 * p); }; // a sine over half a turn, 4096 to one
const sine = (t) => { const u = t & 8191; return u < 4096 ? half(u) : -half(u - 4096); }; // 8192 to a turn

const soft = (f) => (f * f * (768 - 2 * f)) >> 16; // from 0 to 256, slow at both ends
const root = (v) => { let r = 0; for (let b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };

export function setup(params) {
  const dice = () => Math.floor(Math.random() * 4294967296) >>> 0;
  const s = params.st = {
    k: new Int32Array(4), on: 0, part: 0, run: 0, breath: 0, sway: 0, my: 0, p: FAR * 256, y: [0, 0], age: [9999, 9999],
    grain: new Uint8Array(GRAINS + 1), wave: new Int16Array(WAVE + 1), swell: new Int16Array(256), tone: [new Uint32Array(1024), new Uint32Array(1024)], look: new Int32Array(256),
    off: [new Int32Array(N), new Int32Array(N)], too: [new Int32Array(N), new Int32Array(N)], of: [new Int32Array(N), new Int32Array(N)], step: new Int32Array(N), late: new Int32Array(N), hold: new Int32Array(N), give: new Int32Array(N),
    a: new Int32Array(N), pull: new Int32Array(N), wind: new Int32Array(N), near: new Int32Array(N), sum: [new Int32Array(W + 1), new Int32Array(W + 1)],
  };
  for (let i = 0; i < GRAINS; i++) s.grain[i] = dice() >>> 24;
  s.grain[GRAINS] = s.grain[0];
  for (let o = 0; o < 2; o++) for (let i = 0, from = 0, to = 0, here = 0, next = dice() >>> 6; i < N; i++) { // the light on a sheet lies in patches. Every so many strands have their own, and those between have some of both
    if (i === to) from = to, to += WIDE[0] + (i >> 4) + (dice() >>> 24) % WIDE[1], here = next, next = dice() >>> 6;
    s.off[o][i] = here, s.too[o][i] = next, s.of[o][i] = soft(div((i - from) * 256, to - from));
  }
  for (let i = 0, f = 268435456; i <= WAVE; i++) { // a swing that dies away
    s.wave[i] = (((sine(div((i % TURN) * 8192, TURN)) * (f >> 16)) >> 12) * min(256, WAVE - i)) >> 8;
    f -= div(f, 175);
  }
  for (let i = 0; i < 256; i++) s.swell[i] = 256 + ((sine(i * 32) * DEEP) >> 12);
  for (let i = 0, f = 268435456, g = 268435456; i < N; i++) {
    const far = i * APART + (APART >> 1) + STILL * 256, long = (far * LONG) >> 8; // 256 to an LED
    s.step[i] = div(16777216, long), s.late[i] = div(BREATH * 65536, (RATE * long) >> 8);
    s.hold[i] = f >> 16, s.give[i] = g >> 16; // how much the pull and a push are felt so far out, 4096 to all of it
    f -= div(f, 76), g -= div(g, 36);
  }
  for (let o = 0; o < 2; o++) for (let i = 0, f = 1073741824, c = 0; i < 1024; i++) { // 128 to a sheet as it lies undisturbed
    const v = root((1024 - (f >> 20)) * 1024); // the root, so that a line that falls half on one LED and half on the next looks as bright as on one
    while (v > INK[o][c + 1][0]) c++;
    const p = INK[o][c], q = INK[o][c + 1];
    for (let z = 1; z < 4; z++) s.tone[o][i] |= (p[z] + div((q[z] - p[z]) * (v - p[0]), q[0] - p[0])) << (8 * z - 8);
    f -= div(f, 270);
  }
  s.my = 20 * 65536 + (dice() >>> 13);
}

function tune(s) {
  const a = s.k[0] >> 4, b = s.k[1] >> 5, c = s.k[2] >> 4, d = clip(div(((s.k[3] >> 4) - 246) * 4096, 3850), 0, 4096); // 4096 to one, and b 8192
  const w = 6400 + ((4700 * a) >> 12) + ((((1000 * a) >> 12) * a) >> 12), wind = (w * w) >> 12; // 4096 to one
  const gap = ((1728 - ((192 * b) >> 12)) * b) >> 12, hit = (((2500 * b) >> 12) * (4096 - ((FARTHER * a) >> 12))) >> 12; // 256 to an LED
  const p = 3338 - ((1846 * c) >> 12);
  s.p = (p * p) >> 8; // 256 to an LED
  for (let i = 0; i < N; i++) {
    s.a[i] = gap + i * APART, s.pull[i] = (hit * s.hold[i]) >> 12;
    s.wind[i] = div(wind * 408, s.a[i] + 256); // how far on in the table a strand gets in an LED, 256 to an entry
    s.near[i] = s.a[i] - ((s.pull[i] * 350) >> 8) - 256;
  }
  for (let i = 0; i < 256; i++) { // how bright a grain is, 128 to a sheet as it lies undisturbed
    const whole = 22 + div(i * i, 330), few = max(0, i - 146) * 6;
    s.look[i] = whole + (((few - whole) * d) >> 12);
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * ms, ms + 40), moved = true; // as the knobs stand when it starts
  }
  if (moved) tune(s);
  s.on = 1;
  s.run = (s.run + ms * RATE) & 67108863, s.breath = (s.breath + ms * BREATH) & 65535, s.sway = (s.sway + ms) % 65536;
  s.my -= ms * (GO[0] + ((GO[1] * sine(s.sway >> 1)) >> 12)); // from the middle of the panel, 65536 to an LED
  const whole = s.p * 256;
  while (s.my < -(whole >> 1)) s.my += whole;
  while (s.my > whole >> 1) s.my -= whole;
  for (let o = 0; o < 2; o++) s.age[o] = min(9999, s.age[o] + ms);
  if (input && input.btnPressed && input.btnPressed[1]) {
    const o = s.age[0] > s.age[1] ? 0 : 1;
    if (s.age[o] >= LAST) { // beside the unseen thing. A second tap close after the first goes to the other half, so that it does not sweep the same LEDs again
      const last = s.y[1 - o];
      s.age[o] = 0, s.y[o] = s.age[1 - o] >= LAST ? clip(64 + (s.my >> 16), 24, 104) : last < 64 ? last + 48 : last - 48;
    }
  }
}

const patch = (grain, u) => { const g = (u >> 16) & (GRAINS - 1); return grain[g] + (((grain[g + 1] - grain[g]) * soft((u >> 8) & 255)) >> 8); };

export function draw(display, params) {
  const s = params.st, { a, pull, wind, near, give, step, late, grain, wave, swell, look } = s;
  const lean = LEAN[0] + ((LEAN[1] * sine((s.sway >> 2) + 1100)) >> 12), mid = 32 * 256 + ((ASIDE * 256 * sine(s.sway >> 2)) >> 12), my = 64 * 64 + (s.my >> 10), p = s.p >> 2;
  const calm = 2048 + div(2048 * p, FAR * 64); // where they come close behind one another each pulls less
  for (let y = 0; y < H; y++) {
    const x0 = mid - lean * (y - 64);
    let push = 0;
    for (let o = 0; o < 2; o++) if (s.age[o] < LAST) { // a tap
      const t = s.age[o], u = mag(mag(y - s.y[o]) * 64 - div(t * RUN * 64, 1000)), r = BUMP * 64;
      if (u < r) { const q = 4096 - div(((u * u) >> 6) * 4096, r * BUMP), e = t < RISE ? soft(div(t * 256, RISE)) << 4 : div((LAST - t) * 4096, LAST - RISE); push += (((PUSH * ((q * q) >> 12)) >> 12) * e) >> 12; }
    }
    for (let o = 0; o < 2; o++) { // the sheet on the left runs down, the one on the right up
      const sum = s.sum[o], off = s.off[o], too = s.too[o], of = s.of[o], run = o ? s.run : -s.run, room = o ? W * 256 - x0 : x0 + 256;
      sum.fill(0);
      let d = (o ? my - y * 64 : y * 64 - my) % p; // how far back it passed the last of them, 64 to an LED
      if (d < 0) d += p;
      const force = ((((4096 - div(d * 4096, p)) * calm) >> 12) * soft(min(256, div(d * 256, BEGIN * 64)))) >> 8;
      let last = 0;
      for (let i = 0; i < N; i++) {
        let v = a[i] + ((push * give[i]) >> 12);
        const h = (d * wind[i]) >> 6, e = h >> 8;
        if (e < WAVE) {
          const w = wave[e] + (((wave[e + 1] - wave[e]) * (h & 255)) >> 8), b = swell[((s.breath - ((d * late[i]) >> 6)) >> 8) & 255];
          v -= ((((((pull[i] * force) >> 12) * b) >> 8) * w) >> 12);
        }
        const x = o ? x0 + v : x0 - v, lo = min(x, last), wide = mag(x - last);
        last = x;
        if (!i) continue;
        if (near[i - 1] > room) break; // no strand from here on comes back onto the panel
        if (lo + wide < -256 || lo >= W * 256) continue;
        const u = y * step[i] + run, g = patch(grain, off[i] + u), l = look[g + (((patch(grain, too[i] + u) - g) * of[i]) >> 8)];
        if (wide <= 256) { // the light between two strands falls on an LED or two
          for (let j = 0, c = lo + (wide >> 2); j < 2; j++, c += wide >> 1) { // in two halves, or the LEDs show between the strands
            const k = c >> 8, f = c & 255;
            if (k >= 0 && k < W) sum[k] += (l * (256 - f)) >> 1;
            if (k >= -1 && k < W) sum[k + 1] += (l * f) >> 1;
          }
        } else { // they are drawn apart, and it is spread so much thinner
          const from = max(0, lo + 128), to = min(W * 256, lo + wide + 128), thin = div(l * 65536, wide);
          for (let k = from >> 8, at = from; at < to; k++) { const end = min(to, (k + 1) * 256); sum[k] += (thin * (end - at)) >> 8, at = end; }
        }
      }
    }
    const [m, n] = s.sum;
    for (let x = 0; x < W; x++) {
      const l = m[x], r = n[x], t = s.tone[0][min(1023, (l + r) >> 9)], q = s.tone[1][min(1023, (l + r) >> 9)];
      let c = !r ? t : q;
      if (l && r) { const f = div(r >> 4, ((l + r) >> 12) || 1), g = min(256, f); c = (((((t & 0xff00ff) * (256 - g) + (q & 0xff00ff) * g) >>> 8) & 0xff00ff) | ((((t >> 8) & 255) * (256 - g) + ((q >> 8) & 255) * g) & 0xff00)) >>> 0; }
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
