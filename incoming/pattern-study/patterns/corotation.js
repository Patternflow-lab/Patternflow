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
// @knobs Stray=-1..1, Heft=0..4, Split=0..1, Sparse=0.06..1
// Buttons: K2 tap pushes the two sheets apart at one spot, and the push runs off along the gap both ways
//
// Knob 1: Stray. How far the strands go each their own way. Down here they keep in step and the whole panel winds from side to side as one, up there no two of them lean alike and they cross in fans
// Knob 2: Heft. How heavy the unseen thing is. At nothing there is no gap and the two sheets run edge to edge, up there it holds them half the panel apart and bends both of them right out to the corners
// Knob 3: Split. How many gaps there are. Down here there is the one, up there each sheet has come apart into four and every one of them waves by itself
// Knob 4: Sparse. How little of the light there is. Down here both sheets glow from end to end, up there it has drawn together into a few long tongues with nothing between them
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const N = 53, FINE = 14, WIDER = 27; // how many strands a sheet is laid out with, and from which on they lie two LEDs apart and three. Before that it is one. The light lies between one and the next
const CUT = [[0, 8, 17, 25, N], [0, 12, 19, 28, N]]; // at which strands a sheet comes apart
const SHIFT = [0, 74, 31, 118], ROOM = [1000, 700]; // how many LEDs further on the unseen thing in each of those gaps is, and how wide they get, 256 to an LED, and how much more with K2 up, and half of that again with K3 up
const WIDE = [[5, 7], [2, 3]]; // how many strands a patch is wide at the least, and how many more it may be, where they lie close and further out
const SHADE = 110; // how much darker a patch is on the side away from the gap, 256 to all of it
const DIP = 16; // how much darker all of it gets on the way with K4, so that the dark goes out first, 128 to a sheet as it lies undisturbed
const GRAINS = 1024; // how many patches there are to a strand before it starts over
const TURN = 160, WAVE = 2048; // a swing is so many entries of the table, and it holds so many
const RATE = 78; // how many patches go by in a thousandth of a second, 65536 to one. The same everywhere, for where the sheet is faster they are longer
const LONG = 170, STILL = 15; // how long a patch is, 256 to an LED for each LED it is away from the gap, and how many LEDs are added to that
const BREATH = 11, DEEP = 90, LATE = 1500; // how fast the pull comes and goes, 65536 to a turn in a thousandth of a second, how much of it, 256 to all, and how much earlier that was an LED further on
const BEGIN = 14; // how many LEDs it takes until a strand feels all of the pull
const FAR = 170, NEAR = 120; // how many LEDs lie between two unseen things in one gap with K3 down and with K3 up
const GO = [620, 440]; // how fast the unseen thing goes up the panel, 65536 to an LED in a thousandth of a second, and how much of that comes and goes
const LEAN = [150, 110], ASIDE = 7; // how the gap leans, 256 to an LED sideways for each LED down, how far that sways, and how many LEDs the whole of it goes to either side
const STEP = 640, HEAVE = 2500; // how far on in the table all of them get in an LED with K1 down, 256 to an entry, and how much farther they swing there, 4096 to twice as far
const BEND = 24, FAN = 2700, SPOKE = 350; // how many LEDs the whole panel bends to either side with K1 down, how far a strand crosses over with K1 up, 4096 to all the way to the gap, and how much further on in the turn it is for each LED further out, 8192 to a turn
const PUSH = 2400, RUN = 45, BUMP = 22, RISE = 200, LAST = 1300; // how far a tap pushes the edges, 256 to an LED, how many LEDs a second that runs, how many LEDs it is long either way, in how many thousandths of a second it swells and after how many it is over
const INK = [ // what the two sheets look like from dark to where they crowd, 1024 to all of it
  [[0, 0, 0, 0], [240, 0, 20, 40], [450, 0, 112, 100], [640, 50, 206, 140], [800, 176, 250, 180], [900, 242, 255, 226], [1024, 254, 255, 250]],
  [[0, 0, 0, 0], [240, 32, 4, 46], [450, 176, 82, 22], [640, 255, 186, 36], [800, 255, 234, 136], [900, 255, 252, 226], [1024, 255, 255, 250]],
];

const half = (t) => { const p = (t * (4096 - t)) >> 12; return div(65536 * p, 20480 - 4 * p); }; // a sine over half a turn, 4096 to one
const sine = (t) => { const u = t & 8191; return u < 4096 ? half(u) : -half(u - 4096); }; // 8192 to a turn

const spot = (i) => (i < FINE ? i : i < WIDER ? 2 * i - FINE : 3 * i - FINE - WIDER); // how many LEDs a strand is away from the edge of its sheet
const soft = (f) => (f * f * (768 - 2 * f)) >> 16; // from 0 to 256, slow at both ends
const sooner = (o) => (o * (6144 - (o >> 1))) >> 12; // from 0 to 4096, half as quick again at first, so that the first step of a knob shows
const root = (v) => { let r = 0; for (let b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };

export function setup(params) {
  const dice = () => Math.floor(Math.random() * 4294967296) >>> 0, two = (n) => [new Int32Array(n), new Int32Array(n)];
  const s = params.st = {
    k: new Int32Array(4), on: 0, part: 0, run: 0, breath: 0, sway: 0, my: 0, p: FAR * 256, y: [0, 0], age: [9999, 9999],
    grain: new Uint8Array(GRAINS + 1), wave: new Int16Array(WAVE + 1), swell: new Int16Array(256), thin: new Uint16Array(1024), tone: [new Uint32Array(1024), new Uint32Array(1024)], look: new Int32Array(256),
    fan: two(N), clear: [two(N + 1), two(N + 1)], bend: 0, off: two(N), shade: two(N), step: new Int32Array(N), hold: new Int32Array(N + 1), give: new Int32Array(N),
    a: two(N), pull: two(N), wind: two(N), near: two(N + 1), open: new Int32Array(5), sum: two(W + 8), rise: two(W + 2),
  };
  for (let i = 0; i < GRAINS; i++) s.grain[i] = dice() >>> 24;
  s.grain[GRAINS] = s.grain[0];
  for (let o = 0; o < 2; o++) for (let i = 0, from = 0, to = 0, here = 0; i < N; i++) { // the light on a sheet lies in patches, one behind the other like slates. Every so many strands have their own
    if (i === to) from = to, to += WIDE[i < FINE ? 0 : 1][0] + (dice() >>> 24) % WIDE[i < FINE ? 0 : 1][1], here = dice() >>> 6;
    s.off[o][i] = here, s.shade[o][i] = 256 - div((i - from) * SHADE, to - from);
  }
  for (let i = 0, f = 268435456; i <= WAVE; i++) { // a swing that dies away
    s.wave[i] = (((sine(div((i % TURN) * 8192, TURN)) * (f >> 16)) >> 12) * min(256, WAVE - i)) >> 8;
    f -= div(f, 175);
  }
  for (let i = 256; i < 1024; i++) s.thin[i] = min(65535, div(16777216, i));
  for (let i = 0; i < 256; i++) s.swell[i] = 256 + ((sine(i * 32) * DEEP) >> 12);
  for (let i = 0, f = 268435456, g = 268435456; i < N; i++) {
    s.step[i] = div(16777216, ((spot(i) + STILL) * 256 * LONG) >> 8);
    s.hold[i] = f >> 16, s.give[i] = g >> 16; // how much the pull and a push are felt so far out, 4096 to all of it
    for (let n = spot(i); n < spot(i + 1); n++) f -= div(f, 38), g -= div(g, 18);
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
  const a = s.k[0] >> 4, b = s.k[1] >> 5, c = sooner(s.k[2] >> 4), d = sooner(clip(div(((s.k[3] >> 4) - 246) * 4096, 3850), 0, 4096)); // 4096 to one, and b 8192
  const up = max(0, a), down = max(0, -a);
  const wind = 10000; // 4096 to one
  const reach = down + (((4096 - down) * max(0, b - 4096)) >> 13); // the heavier the unseen thing, the deeper into the sheet it is felt
  const gap = ((1495 + ((553 * b) >> 12)) * b) >> 12, hit = ((((1000 + ((1500 * b) >> 12)) * b) >> 12) * (4096 + ((HEAVE * down) >> 12))) >> 12; // 256 to an LED
  s.bend = (BEND * 256 * down) >> 12;
  const fan = FAN - ((FAN * c) >> 13); // the more pieces, the less they cross
  const p = 3338 - ((div(3338 * (FAR - NEAR), FAR * 2) * c) >> 12), room = ROOM[0] + ((ROOM[1] * (b + c)) >> 13);
  s.p = (p * p) >> 8; // 256 to an LED
  for (let g = 1; g < 4; g++) s.open[g] = clip(((c * 7) >> 2) - (g - 1) * 1536, 0, 4096); // how far each of the other gaps is open, the nearest first
  for (let o = 0; o < 2; o++) {
    for (let g = 0, at = gap; g < 4; g++) {
      const from = CUT[o][g], much = g ? s.open[g] : 0;
      at += (room * much) >> 12;
      for (let i = from; i < CUT[o][g + 1]; i++) {
        const far = gap + spot(i) * 256, own = 768 + (spot(i) - spot(from)) * 256; // how far it is from the first gap and from its own
        s.a[o][i] = at + spot(i) * 256;
        let pull = (hit * (s.hold[i] + (((4096 - s.hold[i]) * reach) >> 12))) >> 12, turn = div(wind * 408, far + 256);
        pull += (((((room * 5) >> 3) * s.hold[i - from] >> 12) - pull) * much) >> 12;
        turn += ((div(wind * 408, own + 256) - turn) * much) >> 12;
        s.pull[o][i] = pull, s.wind[o][i] = turn + (((STEP - turn) * down) >> 12); // how far on in the table a strand gets in an LED, 256 to an entry
        s.fan[o][i] = (((((spot(i) * 256 * up) >> 12) * fan) >> 12) * sine(spot(i) * SPOKE)) >> 12;
      }
    }
    s.near[o][N] = s.clear[0][o][N] = s.clear[1][o][N] = 1 << 30;
    for (let i = N - 1; i >= 0; i--) {
      const at = s.a[o][i], f = s.fan[o][i];
      s.near[o][i] = min(s.near[o][i + 1], at - mag(f) - ((s.pull[o][i] * 350) >> 8) - 256);
      s.clear[0][o][i] = min(s.clear[0][o][i + 1], at + f), s.clear[1][o][i] = min(s.clear[1][o][i + 1], at - f); // the nearest that one from here on comes, with the fan all the way over to one side and to the other
    }
  }
  for (let i = 0; i < 256; i++) { // how bright a patch is, 128 to a sheet as it lies undisturbed
    const whole = 16 + div(div(i * i, 16) * i, 4900), few = max(0, i - 146) * 6;
    s.look[i] = max(0, whole + (((few - whole) * d - DIP * ((d * (4096 - d)) >> 10)) >> 12));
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

export function draw(display, params) {
  const s = params.st, { give, step, grain, wave, swell, look, open, thin } = s;
  const lean = LEAN[0] + ((LEAN[1] * sine((s.sway >> 2) + 1100)) >> 12), mid = 32 * 256 + ((ASIDE * 256 * sine(s.sway >> 2)) >> 12), my = 64 * 64 + (s.my >> 10), p = s.p >> 2;
  const calm = 2048 + div(2048 * p, FAR * 64); // where they come close behind one another each pulls less
  for (let y = 0; y < H; y++) {
    const x0 = mid - lean * (y - 64) + ((s.bend * sine(y * 64 - (s.sway >> 1))) >> 12), spread = sine(y * 48 + ((s.sway * 3) >> 3));
    let push = 0;
    for (let o = 0; o < 2; o++) if (s.age[o] < LAST) { // a tap
      const t = s.age[o], u = mag(mag(y - s.y[o]) * 64 - div(t * RUN * 64, 1000)), r = BUMP * 64;
      if (u < r) { const q = 4096 - div(((u * u) >> 6) * 4096, r * BUMP), e = t < RISE ? soft(div(t * 256, RISE)) << 4 : div((LAST - t) * 4096, LAST - RISE); push += (((PUSH * ((q * q) >> 12)) >> 12) * e) >> 12; }
    }
    for (let o = 0; o < 2; o++) s.sum[o].fill(0), s.rise[o].fill(0);
    for (let o = 0; o < 2; o++) { // the sheet on the left runs down, the one on the right up
      const a = s.a[o], pull = s.pull[o], wind = s.wind[o], fan = s.fan[o], clear = s.clear[spread < 0 ? 1 : 0][o], near = s.near[o], off = s.off[o], shade = s.shade[o], cut = CUT[o], run = o ? s.run : -s.run, room = o ? W * 256 - x0 : x0 + 256, miss = (o ? -x0 : x0 - W * 256) - 256;
      let last = 0;
      for (let g = 0; g < 4 && near[cut[g]] <= room; g++) {
        let d = ((o ? my - y * 64 : y * 64 - my) + ((SHIFT[g] * open[g]) >> 6)) % p; // how far back it passed the last of them, 64 to an LED
        if (d < 0) d += p;
        const force = ((((((4096 - div(d * 4096, p)) * calm) >> 12) * soft(min(256, div(d * 256, BEGIN * 64)))) >> 8) * swell[((s.breath - ((d * LATE) >> 6)) >> 8) & 255]) >> 8;
        const turned = g & 1 ? cut[g] + ((open[g] * (cut[g + 1] - cut[g] + 1)) >> 12) : 0; // as a gap opens the light past it takes the colour of the other sheet, strand by strand. In every other piece
        const swung = (much, turn) => { // how far a strand has swung so far back
          const h = (d * turn) >> 6, e = h >> 8;
          return e < WAVE ? (much * (wave[e] + (((wave[e + 1] - wave[e]) * (h & 255)) >> 8))) >> 12 : 0;
        };
        let was = 0, v = 0, much = 0, at = 0;
        for (let i = cut[g], gone = false; i < cut[g + 1] && !gone; i++) {
          const before = v, pulled = much;
          at = i;
          much = (pull[i] * force) >> 12, v = a[i] + ((push * give[i] + fan[i] * spread) >> 12);
          const side = v - much > room + 256 ? 1 : v + much < miss ? -1 : 0, same = side && side === was;
          gone = side > 0 && a[i] + (((clear[i] - a[i]) * mag(spread)) >> 12) - much > room + 256; // no strand from here on comes back onto the panel
          if (was && !same) { const w = before - swung(pulled, wind[i - 1]); last = o ? x0 + w : x0 - w; }
          was = side;
          if (same) continue; // both this one and the one before it lie off the panel, on the same side
          const w = v - swung(much, wind[i]), x = o ? x0 + w : x0 - w, lo = min(x, last), wide = mag(x - last);
          last = x;
          if (!i || lo + wide < -256 || lo >= W * 256) continue;
          const u = off[i] + y * step[i] + run, n = (u >> 16) & (GRAINS - 1);
          let l = look[((grain[n] + (((grain[n + 1] - grain[n]) * ((u >> 8) & 255)) >> 8)) * shade[i]) >> 8];
          if (i >= FINE) l *= i < WIDER ? 2 : 3;
          if (i === cut[g]) l = (l * (4096 - open[g])) >> 12; // across a gap that opens there is less and less
          const z = i < turned ? 1 - o : o;
          if (wide <= 256) { // the light between two strands goes in two halves, and each falls on an LED or two. There is room for three more LEDs at either end of a line
            const c = lo + (wide >> 2), t = c + (wide >> 1), j = (c >> 8) + 3, k = (t >> 8) + 3, f = l * (c & 255), h = l * (t & 255), sum = s.sum[z];
            sum[j] += l * 256 - f, sum[j + 1] += f, sum[k] += l * 256 - h, sum[k + 1] += h;
          } else { // they are drawn apart, and it is spread so much thinner. What is noted is where it begins and where it ends
            const from = max(0, lo + 128), to = min(W * 256, lo + wide + 128);
            if (from < to) {
              const by = wide < 1024 ? 0 : wide < 4096 ? 2 : 4, m = (l * thin[min(1023, wide >> by)]) >> (7 + by), j = from >> 8, k = to >> 8, f = (m * (from & 255)) >> 8, h = (m * (to & 255)) >> 8, rise = s.rise[z];
              rise[j] += m - f, rise[j + 1] += f, rise[k] -= m - h, rise[k + 1] -= h;
            }
          }
        }
        if (was) { const w = v - swung(much, wind[at]); last = o ? x0 + w : x0 - w; } // the next piece begins beside it
      }
    }
    const [m, n] = s.sum, [f, g] = s.rise;
    for (let x = 0, p = 0, q = 0; x < W; x++) {
      p += f[x], q += g[x];
      const l = m[x + 3] + p, r = n[x + 3] + q, at = min(1023, (l + r) >> 9);
      let c = s.tone[r ? 1 : 0][at];
      if (l && r) { // where the two lie over each other each has its share
        const t = s.tone[0][at], g = min(256, div(r >> 4, max(1, (l + r) >> 12)));
        c = ((((t & 0xff00ff) * (256 - g) + (c & 0xff00ff) * g) >>> 8) & 0xff00ff) | ((((t >> 8) & 255) * (256 - g) + ((c >> 8) & 255) * g) & 0xff00);
      }
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
