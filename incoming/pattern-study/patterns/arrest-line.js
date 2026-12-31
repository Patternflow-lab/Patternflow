// ===== Patternflow pattern =====
// Title:   Arrest Line
// Family:  arrest-line
// Idea:    A wave runs through a sheet, and a front follows it down the panel.
//          Where the front has passed the sheet has set, and every LED stands
//          as high as the wave had it at that moment. So the wave is there
//          twice. In the seams it runs, black with blue on its crests, and
//          between them it is held, warm along the edge that has only just
//          set and darker the longer it has stood. The front is slower than
//          the wave, so what it leaves is the same ridges packed closer. At
//          the far edge the next seam lets go of them again.
//          (A wave that is held where a front has passed, as ripples are in a
//          melt that sets. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 807, sheet 809
// Round:   809
// ===============================
// @matrix 64x128
// @knobs Turn=0..1, Hold=0..4, Reach=0..1, Seams=0.06..1
// Buttons: K2 tap splits what is held
//
// Knob 1: Turn. Which way the seams run. Down here they lie across the panel and move down it. On the way up they lean over about a place by its left edge, and up there they stand upright, a little closer together, and move from right to left, and the ridges between them stand on end with them
// Knob 2: Hold. How much of the wave is held. Down here nothing is, and it runs over the whole panel. From the first click a strip of it sets and broadens, in the middle there is as much of the one as of the other, and up there only a crack is left for it to run in. A tap splits what is held along its length, from a hairline to a gap in a third of a second, and a second later it has set again
// Knob 3: Reach. How far the seams reach up and down. Down here they are nearly level. On the way up they fold deeper, and up there what is held stands in tall slanting blades from one end of the panel to the other
// Knob 4: Seams. How many seams there are. Down here there is about one in the length of the panel. On the way up they crowd together, and up there four of them leave narrow strips, with only spots of the wave between
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 132; // the longest step the wave takes, 7680 to a second. A frame is cut into as few even steps as go into it
const NX = 17, NY = 33, NN = NX * NY; // where the seams run is worked out at every fourth LED
const THICK = 5, OUT = 2, SINK = 13; // how much of the swing is lost in a sixtieth of a second, 256 to all, and at the rim, 4 to all, and how hard an LED is drawn back to level, 2048 to all
const LONG = [4681, 3745], PUSH = [660, 80], BEAT = [18, 15]; // the two swells that keep it moving: how far round they are from one LED to the next and how hard they push, and how fast they go round, 65536 to a turn
const ROUND = [3100, -2225], AWAY = [1360, 1840]; // how fast the places they come from go round and how far off they are, 16 to an LED
const PACE = 1100, GRIP = 60, EVEN = 19, HOME = 65; // how far the seams go in a 120th of a second where it is calm, 1048576 from one to the next, how much of that is lost where it is rough, 256 to all, and how they are kept in line
const COUNT = [1229, 2700, 800], HOLD = [34078, 15073, 4260]; // how many seams there are in the length of the panel, 1024 to one, how many more with K4 up and, 4096 to as many again, with K1 up, and half of how much of the way between two of them is loose with K2 down, where it opens and up, 65536 to all
const BEND = [2304, 11264], NODES = 8, SLIDE = 6; // how far a seam reaches up and down, 256 to an LED, with K3 down and how much further up there, and how far that carries its folds along it, 4 to one
const LAST = 896, HARD = 1600, BROAD = 8; // how long a knock takes, how hard it is and how broad
const KNOCKS = 4, SPLIT = [2304, 7936], GAP = [6, 15000], OVER = 14080; // how long a split takes to open and to close again, how wide it gets and when it is over right across the panel
const COLD = [[26, 8, 40], [120, 70, 120], [235, 175, 180], [255, 246, 236]], HOT = [[0, 0, 0], [0, 14, 100], [24, 60, 255], [150, 200, 255]];
const CREST = [240, 220]; // how much light a crest takes from how high it is, and how much of it stays dark
const LAMP = [845, 1306]; // which way the light falls, 1024 to one

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, clock: 0,
    u: new Int16Array(W * H), v: new Int16Array(W * H), m: new Int16Array(W * H), age: new Int16Array(W * H),
    d: new Int32Array(NN), was: new Int32Array(NN),
    seam: new Int32Array(NN), edge: new Int32Array(NN), far: [new Int32Array(NN), new Int32Array(NN)], force: new Int32Array(NN), split: [], bar: [0, 1, 2].map(() => new Int32Array(W + 2)),
    next: 0, sway: [], bend: new Int32Array(NODES), beat: [0, 0], from: [0, 0], live: 0, hit: 0, hx: 0, hy: 0, bump: new Int16Array(BROAD * BROAD),
    push: [new Int16Array(256), new Int16Array(256)], soft: new Int16Array(1024), cold: new Uint32Array(640), hot: new Uint32Array(512), lie: new Int32Array(512),
  };
  for (let i = 0; i < 256; i++) for (let j = 0; j < 2; j++) s.push[j][i] = (sine(i * 256) * PUSH[j]) >> 14; // how hard, a turn of it
  for (let i = 0; i < 1024; i++) { const l = (i - 512) * 16, q = root(1048576 + l * l, 1024 + mag(l)); s.soft[i] = div(l * 1024, q); } // a slope, 1024 to one, and how much light it takes, short of 1024
  for (let i = 0; i < 512; i++) s.lie[i] = (s.soft[(i >> 1) + 384] * 164) >> 10;
  for (let i = 0; i < 640; i++) s.cold[i] = tone(COLD, clip(i - 64, 0, 512));
  for (let i = 0; i < 512; i++) s.hot[i] = tone(HOT, clip(((s.soft[i + 256] * CREST[0]) >> 8) - CREST[1], 0, 512));
  for (let i = 0; i < NODES; i++) s.sway.push([deal(s, 65536), 355 + deal(s, 425), deal(s, 65536), 155 + deal(s, 140)]);
  for (let i = 0; i < KNOCKS; i++) s.split.push({ t: 65536, p: 0, d: new Int32Array(NN), w: new Int32Array(NN) });
  s.from[0] = deal(s, 65536), s.from[1] = deal(s, 65536), s.clock = deal(s, 65536) * 1024;
  for (let i = 0; i < BROAD * BROAD; i++) s.bump[i] = div((BROAD * BROAD - i) * (BROAD * BROAD - i) * HARD, BROAD ** 4);
  const k = [0, 131072, 0, 3932];
  for (let i = 0; i < 4; i++) s.k[i] = k[i];
  for (let i = 0; i < 260; i++) map(s, 256), move(s, 256);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.imul(s.clock, rate) >>> 16; // where something is that goes round so fast, 65536 to a turn
const root = (n, r) => { for (let i = 0; i < 4; i++) r = (r + div(n, r)) >> 1; return r; }; // from a guess that is not far off
function tone(ink, i) {
  const j = min(2, div(i * 3, 512)), f = i * 3 - j * 512;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (ink[j][z] + (((ink[j + 1][z] - ink[j][z]) * f) >> 9)) << (8 * z);
  return all;
}

function reach(from, x, y, anew) { // how far every fourth LED is from there, 16 to an LED
  let r = 0;
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) {
    const p = i * 64 - x, w = j * 64 - y, n = p * p + w * w + 1;
    if (anew) r = root(n, q ? max(16, i ? r : from[q - NX]) : max(mag(p), mag(w)) + 16);
    else r = from[q], r = (r + div(n, r)) >> 1; // it was much the same a frame ago
    from[q] = r;
  }
}

function map(s, n) { // where the seams are now, and what lies between them, at every fourth LED
  const { d, was, v, seam, edge, bend } = s, [k1, k2, k3, k4] = s.k;
  let sum = 0;
  for (let q = 0; q < NN; q++) was[q] = d[q];
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) { // a seam goes slower where it is rough
    const z = min(H - 1, j * 4) * W + min(W - 4, i * 4), rough = min(256, (mag(v[z]) + mag(v[z + 1]) + mag(v[z + 2]) + mag(v[z + 3])) >> 5), c = was[q];
    const pull = (i ? was[q - 1] : c) + (i < NX - 1 ? was[q + 1] : c) + (j ? was[q - NX] : c) + (j < NY - 1 ? was[q + NX] : c) - 4 * c;
    d[q] = c + ((n * (((PACE * (65536 - rough * GRIP)) >> 16) + ((pull * EVEN) >> 10))) >> 6);
    sum += d[q];
  }
  const mean = div(sum, NN), back = mean >= 1048576 ? 1048576 : 0;
  for (let q = 0; q < NN; q++) d[q] -= back + ((((d[q] - mean) >> 6) * n * HOME) >> 16);
  const co = sine(16384 + (k1 >> 2)), si = sine(k1 >> 2), thick = 4096 + ((COUNT[2] * si) >> 14); // K1 turns them a quarter round
  const count = ((COUNT[0] + wide(k4 - 3932, COUNT[1] * 1090, 26)) * thick) >> 12, fold = (k3 * (8192 - (k3 >> 4))) >> 16, deep = BEND[0] + ((BEND[1] * fold) >> 12), half = k2 >> 2;
  const anew = !s.live;
  s.live = half < 32768 ? HOLD[0] - (((HOLD[0] - HOLD[1]) * (half >> 3)) >> 12) : HOLD[1] - (((HOLD[1] - HOLD[2]) * ((half - 32768) >> 3)) >> 12);
  const own = 3441 + ((6390 * (k3 >> 4)) >> 12), drift = 8847 - ((2949 * (k3 >> 4)) >> 12);
  for (let i = 0; i < NODES; i++) { // 16384 to one
    const g = s.sway[i], a = sine((g[0] + turn(s, g[1])) & 65535), b = sine((g[2] + turn(s, g[3])) & 65535);
    bend[i] = (i & 1 ? own : -own) + ((a * drift) >> 14) + ((b * 2949) >> 14);
  }
  const step = 3855 - ((900 * (k3 >> 4)) >> 12), off = ((Math.imul(s.clock, 3) + SLIDE * (k3 >> 2)) & 524287), tilt = 1024 + ((sine(turn(s, 3828)) * 1229) >> 14); // how far along it every LED is, 65536 from one bend to the next
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) {
    const x = i * 4 - 8, y = j * 4 - 64, on = (x * co + y * si) >> 6, over = (y * co - x * si) >> 6; // along a seam and across it, 256 to an LED
    const at = div((on * 20 + over * 9) * step, 5120) + off + 2097152, e = (at >> 16) & 7, f = (at & 65535) >> 4, g = (((f * f) >> 12) * (12288 - 2 * f)) >> 12;
    const up = bend[e] + (((bend[(e + 1) & 7] - bend[e]) * g) >> 12);
    seam[q] = ((count * (over + ((deep * up) >> 14) + ((on * tilt) >> 12))) >> 9) - (d[q] >> 4);
  }
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) { // how steep it is there, and from that how quickly an edge is over: four LEDs
    const a = mag(seam[i < NX - 1 ? q + 1 : q] - seam[i ? q - 1 : q]), b = mag(seam[j < NY - 1 ? q + NX : q] - seam[j ? q - NX : q]);
    edge[q] = div(2097152, max(1600, max(a, b) + ((min(a, b) * 3) >> 3)));
  }
  for (let i = 0; i < 2; i++) { // the two swells come from places that go round outside the panel
    const w = (s.from[i] + turn(s, ROUND[i])) & 65535;
    reach(s.far[i], 512 + ((sine((w + 16384) & 65535) * AWAY[0]) >> 14), 1024 + ((sine(w) * AWAY[1]) >> 14), anew);
  }
  const most = min(GAP[1], count * GAP[0]);
  for (const g of s.split) if (g.t < OVER) { // it opens where it was knocked first and further off a little later
    for (let q = 0; q < NN; q++) {
      const w = g.t - ((g.d[q] * 13) >> 3);
      g.w[q] = w <= 0 ? 0 : w < SPLIT[0] ? div(most * w, SPLIT[0]) : max(0, div(most * (SPLIT[0] + SPLIT[1] - w), SPLIT[1]));
    }
    g.t += n;
  }
  spread(s, min(512, n));
}

function spread(s, n) { // and at every LED between
  const { u, v, seam, edge, live, m, age } = s, open = s.split.filter((g) => g.t < OVER), fade = div(16777216, max(1024, 65536 - 2 * live));
  for (let y = 0, q = 0; y < H; y++) {
    const j = (y >> 2) * NX, w = y & 3, at = (z, i) => z[j + i] * (4 - w) + z[j + NX + i] * w;
    for (let i = 0; i < 16; i++) {
      let p = at(seam, i), e = at(edge, i);
      const pp = (at(seam, i + 1) - p) >> 2, ee = (at(edge, i + 1) - e) >> 2, gap = open.map((g) => [at(g.w, i), (at(g.w, i + 1) - at(g.w, i)) >> 2, g.p, g.t < 2 * SPLIT[0]]);
      for (let x = 0; x < 4; x++, q++, p += pp, e += ee) {
        const r = (p << 14) >> 16, own = (live >> 2) - mag(r >> 2); // how far off the middle of a seam it is, and how far inside it
        let far = own;
        for (const z of gap) {
          const d = ((z[0] + z[1] * x) >> 4) - mag((((r - z[2]) << 16) >> 16) >> 2);
          if (z[3] && d > 0 && own <= 0) u[q] -= (u[q] * n) >> 10; // what stood there goes flat as it comes open
          far = max(far, d);
        }
        const g = clip(((((r & 65535) >> 1) - (live >> 1)) * fade) >> 15, 0, 255);
        m[q] = clip((far * (e >> 2)) >> 9, 0, 256);
        age[q] = 166 + ((g * g + ((g * g) >> 3)) >> 8); // how warm it is, most where it has only just stopped
        if (!m[q]) v[q] = 0;
      }
    }
  }
}

function move(s, n) { // every LED is pulled along by the four beside it, but for those that are held
  const { u, v, m, beat, push, far, force, bar } = s;
  for (let left = div(n + STEP - 1, STEP); left > 0; left--) {
    const t = div(n, left);
    n -= t, s.clock = (s.clock + t) | 0;
    for (let i = 0; i < 2; i++) beat[i] = (beat[i] + BEAT[i] * t) & 65535;
    for (let q = 0; q < NN; q++) force[q] = push[0][((far[0][q] * LONG[0] - beat[0] * 16) >> 12) & 255] + push[1][((far[1][q] * LONG[1] - beat[1] * 16) >> 12) & 255];
    if (s.hit) { // a knock comes on and goes off again
      const now = ((s.hit * (LAST - s.hit)) >> 10) * t;
      s.hit = max(0, s.hit - t);
      for (let y = max(0, s.hy - BROAD); y <= min(H - 1, s.hy + BROAD); y++) for (let x = max(0, s.hx - BROAD); x <= min(W - 1, s.hx + BROAD); x++) {
        const w = (x - s.hx) * (x - s.hx) + (y - s.hy) * (y - s.hy);
        if (w < BROAD * BROAD && m[y * W + x]) v[y * W + x] = clip(v[y * W + x] + ((s.bump[w] * now) >> 13), -32000, 32000);
      }
    }
    const lift = (y) => { // how high a row stands, and a little of where it is going
      const g = bar[y % 3], q = y * W;
      for (let x = 0; x < W; x++) g[x + 1] = u[q + x] * 4 + ((v[q + x] * 3) >> 3);
      g[0] = g[1], g[W + 1] = g[W];
      return g;
    };
    for (let y = 0, q = 0, up = lift(0), g = up; y < H; y++, q += W) {
      const down = y < H - 1 ? lift(y + 1) : g, j = (y >> 2) * NX, w = y & 2, at = (i) => force[j + i] * (4 - w) + force[j + NX + i] * w;
      for (let x = 0; x < W; x++) {
        const a = at(x >> 2), f = (a + ((at((x >> 2) + 1) - a) >> 2) * (x & 3)) >> 2, pull = g[x] + g[x + 2] + up[x + 1] + down[x + 1] - 4 * g[x + 1];
        const z = v[q + x] + ((((((pull >> 2) - ((v[q + x] * THICK) >> 8) - ((u[q + x] * SINK) >> 11) + f + 8) >> 4)) * t) >> 3);
        v[q + x] = (clip(z, -32000, 32000) * m[q + x]) >> 8;
        u[q + x] = clip(u[q + x] + ((v[q + x] * t + 256) >> 9), -30000, 30000);
      }
      const rim = (i) => { v[i] -= (v[i] * OUT) >> 2; }; // what runs up to the rim of the panel leaves it
      rim(q), rim(q + W - 1);
      if (!y || y === H - 1) for (let x = 1; x < W - 1; x++) rim(q + x);
      up = g, g = down;
    }
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) {
    const g = s.split[s.next];
    let x = 0, y = 0, q = 0;
    for (let i = 0; i < 12; i++) if (x = 2 + deal(s, NX - 4), y = 4 + deal(s, NY - 8), q = y * NX + x, mag((s.seam[q] & 65535) - 32768) < 9000) break; // well inside what is held
    s.next = (s.next + 1) % KNOCKS, g.t = 0, g.p = s.seam[q] & 65535, s.hit = s.m[y * 4 * W + x * 4] ? LAST : 0, s.hx = x * 4, s.hy = y * 4;
    reach(g.d, x * 64, y * 64, true);
  }
  s.left += us * 24;
  const n = div(s.left, 3125); // 7680 to a second
  s.left -= n * 3125;
  map(s, n), move(s, n);
}

const lay = (c, h, f) => (((((c & 0xff00ff) * (256 - f) + (h & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((c & 0xff00) * (256 - f) + (h & 0xff00) * f) >>> 8) & 0xff00)); // so much of the second in the first, 256 to all

export function draw(display, params) { // how the light falls on what is held, and the crests of what is not
  const { u, m, age, cold, hot, lie } = params.st;
  for (let y = 0, q = 0; y < H; y++) {
    const up = y ? -W : 0, down = y < H - 1 ? W : 0;
    for (let x = 0; x < W; x++, q++) {
      const f = m[q], l = (((u[x < W - 1 ? q + 1 : q] - u[x ? q - 1 : q]) >> 1) * LAMP[0] - ((u[q + down] - u[q + up]) >> 1) * LAMP[1]) >> 14;
      const c = lay(cold[age[q] + lie[clip(l + 256, 0, 511)]], hot[(u[q] >> 7) + 256], f);
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
