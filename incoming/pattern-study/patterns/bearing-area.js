// ===== Patternflow pattern =====
// Title:   Bearing Area
// Family:  bearing-area
// Idea:    A rough red ground with three heavy bars on it, and nobody draws the
//          bars. Two roll about on top and leave white, one rolls about
//          underneath and leaves black, and a bar marks only what it touches.
//          From above it touches the peaks of the ground and from below the
//          pits, so right under a bar everything is taken, and out at its
//          sides only the highest grains are, one LED at a time. The tray
//          they lie in tips slowly round. The bars roll down it, each in its
//          own time, and when one end runs against the side the bar swings
//          round that end. Where a white one goes over the black one the white
//          lies on top.
//          (Two rough things laid on one another touch in very few places.
//          Press harder and the places do not grow, there are more of them.
//          Those who make bearings call how much of a surface is touched at a
//          given depth its bearing area. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 825, sheet 827
// Round:   827
// ===============================
// @matrix 64x128
// @knobs Load=-1..1, Grain=0..4, Bend=0..1, Split=0.06..1
// Buttons: K4 tap knocks the tray. From the frame it is pressed every bar is flung the other way and turns as it goes, and the tray stays tipped to where they went. Tapped again within 1.4 seconds it does so by as much less
//
// Knob 1: Load. How hard the bars press. Down here they touch only the highest grains and are three rows of dots on bare red. It opens halfway up. On the way to the top they sink in and broaden until white and black share the panel and hardly any red is left
// Knob 2: Grain. What the ground is made of. Down here it is dust, every LED on its own, and a bar fades out like chalk. It opens halfway up with grains of two or three LEDs. They grow all the way, and up here the ground is broken stone and a bar touches it in splinters as long as a finger
// Knob 3: Bend. How far the bars are bent. Down here they are straight. On the way up they bow and turn, and at the end each is a ring, the black one broader than the panel
// Knob 4: Split. How many strands a bar has. Down here it is one. On the way up four come out of it, thinner and farther apart, and at the end the panel is hatched with twelve lines that cross. With K3 up they are rings in rings

const W = 64, H = 128;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const BARS = 3, WIDE = [20, 13, 6], ROUND = [46, 34, 24]; // the black one and the two white ones: how far each presses to either side, and how broad a ring it is at the end of K3, in LEDs
const TIP = [0, 21900, 43800], ACROSS = [28, 35, 38], DOWN = [60, 75, 83]; // which way the tray tips for each, 65536 to a turn, and how hard it pulls across and down the panel, LEDs a second in a second
const SWAY = 287000, LILT = 193570, STRAY = 11474; // the tray tips round once in 15 seconds, 2^32 to a round in 1024ths of a second, and now ahead of that and now behind it, once in 22
const ARM = 24, SIDE = 27, ENDS = 56, STIFF = 11, TWIST = 759; // where a bar meets the sides of the tray: how far from its middle, how far out the sides are, how hard they throw it back, and how fast that turns it
const DRAG = 333; // a bar loses so much of its speed in a 1024th of a second, 2^18 to all of it
const CALM = 1434, FLING = [80, 110], SPIN = 4200000, LEAN = 24000, SOON = 56; // a tap: how long before the next counts in full, how fast it flings a bar across and down, how fast it turns it, how far the tray tips round, and how long the half of all that takes
const DEEP = 1024; // the pressure of a bar is looked up by how far off it is, 8 to an LED
const GAP = [14, 12, 9], THIN = 10300; // how far apart the strands of a bar are at the end of K4, and how much thinner each is, 16384 to all of it
const NEAR = [2111, 760, 230]; // how far it is from one LED to the next on the stone at the bottom of K2, halfway and at the top, 256 to an LED
const GROUND = [240, 86, 40], MARK = [[14, 0, 12], [255, 244, 222]]; // the bare ground, and what the bar below and those above leave on it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    sway: 0, lilt: 0, calm: CALM, lean: 0, pu: new Int32Array(BARS), pv: new Int32Array(BARS), ps: new Int32Array(BARS), // what is left to come of a tap
    x: new Int32Array(BARS), y: new Int32Array(BARS), turn: new Uint32Array(BARS), u: new Int32Array(BARS), v: new Int32Array(BARS), spin: new Int32Array(BARS), // where a bar is and how fast it goes, 65536 to an LED, and how it lies, 2^24 to a turn
    bell: new Int16Array(513), press: Array.from({ length: BARS }, () => new Int16Array(DEEP)), last: new Int32Array(BARS), from: new Int32Array(BARS), fine: new Int32Array(BARS), nx: new Int32Array(BARS), ny: new Int32Array(BARS), bow: new Int32Array(BARS), ox: new Int32Array(BARS), oy: new Int32Array(BARS),
    stone: new Uint8Array(W * H), step: 0, ink: new Uint32Array(130),
  };
  s.sway = deal(s, 65536) * 65536, s.lilt = deal(s, 65536) * 65536;
  for (let i = 0; i < BARS; i++) {
    s.x[i] = ((deal(s, 33) - 16) + [-8, 10, 0][i]) * 65536, s.y[i] = ((deal(s, 41) - 20) + [-24, 30, 8][i]) * 65536;
    s.turn[i] = ([1335000, 6140000, 3204000][i] + (deal(s, 65536) - 32768) * 40) & 0xffffff;
    s.u[i] = (deal(s, 41) - 20) * 65536, s.v[i] = (deal(s, 61) - 30) * 65536, s.spin[i] = (deal(s, 65536) - 32768) * 40;
  }
  for (let i = 0, e = 16777216, by = 16777041; i <= 512; i++) { // the pressure to either side of a bar, highest under it and nothing from 1.35 times its breadth
    s.bell[i] = max(0, ((e >> 4) * 1096 >> 18) - 287), e = Math.floor(e * by / 16777216), by = Math.floor(by * 16776866 / 16777216);
  }
  split(s);
  for (let m = 0; m < 2; m++) for (let i = 0; i < 65; i++) for (let c = 0; c < 3; c++) s.ink[m * 65 + i] = s.ink[m * 65 + i] * 256 + GROUND[c] + div((MARK[m][c] - GROUND[c]) * i, 64);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = Math.imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return (((h >>> 8) & 65535) * n) >>> 16;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
function level(from, to, n) { // the highest grain is 255 and the lowest 0, and there are as many of one height as of any other
  const many = new Uint16Array(1024), lo = from.reduce((a, b) => min(a, b)), hi = from.reduce((a, b) => max(a, b)), wide = hi - lo + 1;
  for (let i = 0; i < n; i++) many[div((from[i] - lo) * 1023, wide)]++;
  for (let i = 0, sum = 0; i < 1024; i++) { const m = many[i]; many[i] = div((2 * sum + m) * 255, 2 * n), sum += m; }
  for (let i = 0; i < n; i++) to[i] = many[div((from[i] - lo) * 1023, wide)];
}
function split(s) { // the ground is 48 pieces of broken stone, each a flat face that leans its own way. K2 says from how near it is seen
  const N = 48, at = [], out = new Int32Array(W * H);
  for (let i = 0; i < N; i++) { const a = deal(s, 65536), g = 1475 + deal(s, 820); at.push([deal(s, 1024), deal(s, 2048), (cosine(a) * g) >> 14, (sine(a) * g) >> 14, deal(s, 8192)]); } // 16 to an LED
  const near = (x, y, f) => { let b = 1 << 30, k = 0, u = 0, v = 0; for (let i = 0; i < N; i++) { const dx = ((x - at[i][0] + 2560) & 1023) - 512, dy = ((y - at[i][1] + 5120) & 2047) - 1024, d = dx * dx + dy * dy; if (d < b) b = d, k = i, u = dx, v = dy; } f(k, u, v); };
  for (let n = 0; n < 2; n++) {
    const sum = at.map(() => [0, 0, 0]);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) near(x * 16, y * 16, (k, u, v) => { sum[k][0] += u, sum[k][1] += v, sum[k][2]++; });
    for (let i = 0; i < N; i++) if (sum[i][2]) at[i][0] = (at[i][0] + div(sum[i][0], sum[i][2])) & 1023, at[i][1] = (at[i][1] + div(sum[i][1], sum[i][2])) & 2047;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) near(x * 16, y * 16, (k, u, v) => { out[y * W + x] = at[k][4] + ((at[k][2] * u + at[k][3] * v) >> 4); });
  level(out, s.stone, W * H);
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  s.sway = (s.sway + SWAY * t) >>> 0, s.lilt = (s.lilt + LILT * t) >>> 0;
  s.calm = min(CALM, s.calm + t);
  const hit = input && input.btnPressed && input.btnPressed[3];
  let hard = 0;
  if (hit) hard = div(s.calm * 16384, CALM), s.calm = 0, s.lean += (LEAN * hard) >> 14;
  const lean = div(s.lean * t, t + SOON); // a tap comes in over a few frames, most of it in the first
  s.lean -= lean, s.sway = (s.sway + lean * 65536) >>> 0;
  const tip = (s.sway >>> 16) + ((sine(s.lilt >>> 16) * STRAY) >> 14);
  const steps = (t >> 4) + 1;
  for (let i = 0; i < BARS; i++) {
    const c = cosine(tip + TIP[i]), d = sine(tip + TIP[i]), gx = (c * ACROSS[i]) >> 6, gy = (d * DOWN[i]) >> 6; // 256 to an LED a second in a second
    if (hit) s.pu[i] += (((cosine(tip + TIP[i] + s.lean) * hard) >> 14) * FLING[0]) << 2, s.pv[i] += (((sine(tip + TIP[i] + s.lean) * hard) >> 14) * FLING[1]) << 2, s.ps[i] += ((s.spin[i] < 0 ? -SPIN : SPIN) >> 7) * (hard >> 7);
    const pu = div((s.pu[i] >> 6) * t, t + SOON) << 6, pv = div((s.pv[i] >> 6) * t, t + SOON) << 6, ps = div((s.ps[i] >> 6) * t, t + SOON) << 6;
    s.pu[i] -= pu, s.pv[i] -= pv, s.ps[i] -= ps, s.u[i] += pu, s.v[i] += pv, s.spin[i] += ps;
    for (let n = 0, gone = 0; n < steps; n++) {
      const h = div(t * (n + 1), steps) - gone;
      gone += h;
      // a bar rolls across itself and hardly slides along itself
      const a = s.turn[i] >>> 8, nx = cosine(a), ny = sine(a), f = (gx * nx + gy * ny) >> 14, g = (((gx * -ny + gy * nx) >> 14) * 90) >> 8;
      let fx = (f * nx - g * ny) >> 14, fy = (f * ny + g * nx) >> 14, w = 0;
      for (let e = -1; e < 2; e += 2) { // the sides of the tray throw an end back
        const x = (s.x[i] >> 8) - ((e * ARM * ny) >> 6), y = (s.y[i] >> 8) + ((e * ARM * nx) >> 6), ox = clip(abs(x) - SIDE * 256, 0, 10240) * STIFF, oy = clip(abs(y) - ENDS * 256, 0, 10240) * STIFF;
        const px = x < 0 ? ox : -ox, py = y < 0 ? oy : -oy;
        fx += px, fy += py, w += e * ((px * nx + py * ny) >> 14);
      }
      const drag = (h * DRAG) >> 8;
      s.u[i] += ((fx * h) >> 2) - ((s.u[i] * drag) >> 10), s.v[i] += ((fy * h) >> 2) - ((s.v[i] * drag) >> 10);
      s.spin[i] += ((((w * TWIST) >> 5) * h) >> 5) - ((s.spin[i] * drag) >> 10);
      s.x[i] += (s.u[i] * h) >> 10, s.y[i] += (s.v[i] * h) >> 10, s.turn[i] = (s.turn[i] + ((s.spin[i] * h) >> 10)) & 0xffffff;
    }
  }
  // how hard a bar presses, by how far off it is. K1 presses harder, and then it touches farther out as well
  const k1 = s.k[0] >> 1, k2 = s.k[1] >> 2, k3 = s.k[2] >> 2, k4 = s.k[3] >> 2;
  const low1 = (k1 * (24576 - (k1 >> 1))) >> 14, up1 = k1 - 16384; // K1 does most in its first clicks
  const load = up1 < 0 ? 1229 + ((3359 * low1) >> 14) : 4588 + ((3686 * up1) >> 14), broad = ((up1 < 0 ? 2867 + ((1229 * low1) >> 14) : 4096 + ((4506 * up1) >> 14)) * (16384 - ((k3 * 2458) >> 14))) >> 14; // 4096 takes every grain, and 4096 is as broad as it opens
  const bent = (k3 * (24576 - (k3 >> 1))) >> 14, apart = (k4 * (24576 - (k4 >> 1))) >> 14;
  for (let i = 0; i < BARS; i++) {
    const a = (s.turn[i] >>> 8) + ((bent * 10923) >> 14), nx = cosine(a), ny = sine(a), bow = div(bent * 4, ROUND[i]), out = (ROUND[i] * bent) >> 6; // bow: how far it bends in an LED, 65536 to one. out: the middle of a ring stays where the middle of the bar was
    s.nx[i] = nx, s.ny[i] = ny, s.bow[i] = bow, s.ox[i] = (s.x[i] >> 8) + ((nx * out) >> 14), s.oy[i] = (s.y[i] >> 8) + ((ny * out) >> 14);
    // An LED knows only the square of how far it is from the middle of a ring, less that of the ring. In the list this is turned into how far it is from the bar
    const r = (((WIDE[i] * broad) >> 4) * (16384 - ((THIN * apart) >> 14))) >> 14, gap = (GAP[i] * apart) >> 6, reach = ((r * 5530) >> 12) + ((gap * 3) >> 1), far = reach + ((((reach * bow) >> 12) * reach) >> 13), ring = bow ? div(16777216, bow) : 1 << 30; // 256 to an LED
    const low = reach < ring ? reach - ((((reach * bow) >> 12) * reach) >> 13) : ring >> 1, all = far + low;
    let fine = 5;
    while (all >> fine >= DEEP - 2) fine++;
    s.fine[i] = fine + 8, s.from[i] = low;
    const list = s.press[i], last = all >> fine, per = div(24838144, r);
    let d = -min(reach, ring); // the whole way in, or only to the middle of the ring
    for (let j = 0; j <= last; j++) {
      const want = (j << fine) + (1 << fine >> 1) - low;
      d += div((want - d - ((((d * bow) >> 12) * d) >> 13)) * 4096, max(512, 4096 + ((d * bow) >> 12)));
      const e = abs(d), q = gap ? abs(e - (gap >> 1) - (e > gap ? gap : 0)) : e;
      list[j] = (s.bell[min(512, (q * per) >> 16)] * load) >> 12;
    }
    s.last[i] = last;
  }
  const z = k2 < 8192 ? 0 : 1, f = (k2 - z * 8192) * 2, from = NEAR[z], to = NEAR[z + 1];
  s.step = div(from * to, to + (((from - to) * f) >> 14)); // how far it is from one LED to the next on the stone, 256 to what it is at the top of K2
}

export function draw(display, params) {
  const s = params.st, { press, stone, ink, step } = s, [pa, pb, pc] = press, [sa, sb, sc] = s.fine, [la, lb, lc] = s.last, [wa, wb, wc] = s.bow;
  const f = new Int32Array(3), g = new Int32Array(3);
  for (let y = 0; y < H; y++) {
    for (let i = 0; i < 3; i++) {
      const u = -8064 - s.ox[i], v = y * 256 - 16256 - s.oy[i], p = u >> 3, q = v >> 3;
      f[i] = ((s.nx[i] * u + s.ny[i] * v) >> 6) + ((((p * p + q * q) >> 8) * s.bow[i]) >> 3) + s.from[i] * 256, g[i] = s.nx[i] * 4 + ((s.bow[i] * (u + 128)) >> 8);
    }
    let [fa, fb, fc] = f, [ga, gb, gc] = g, at = 8192 - 32 * step;
    const down = (y - 64) * step + 16384, row = (down >> 8 & 127) * W, more = (down >> 15) * 97; // past the edge of the stone it comes again, every grain at another height
    for (let x = 0; x < W; x++, at += step) {
      const i = fa >> sa, j = fb >> sb, k = fc >> sc, h = (stone[row + (at >> 8 & 63)] + more + (at >> 14) * 75 & 255) * 16 + 8;
      const a = (j >= 0 && j <= lb ? pb[j] : 0) + (k >= 0 && k <= lc ? pc[k] : 0), c = min(i >= 0 && i <= la ? pa[i] : 0, 4740 - a);
      const w = a + h - 4096, b = c - h, n = w > b ? ink[65 + clip((w * 7) >> 6, 0, 64)] : ink[clip((b * 7) >> 6, 0, 64)];
      display.setPixel(x, y, n >>> 16, (n >> 8) & 255, n & 255);
      fa += ga, ga += wa, fb += gb, gb += wb, fc += gc, gc += wc;
    }
  }
}
