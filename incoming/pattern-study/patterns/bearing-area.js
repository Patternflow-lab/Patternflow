// ===== Patternflow pattern =====
// Title:   Bearing Area
// Family:  bearing-area
// Idea:    A rough red ground with three heavy bars on it, and nobody draws the
//          bars. Two roll about on top and leave white, one rolls about
//          underneath and leaves black, and a bar marks only what it touches.
//          From above it touches the peaks of the ground and from below the
//          pits, so right under a bar everything is taken, and out at its
//          sides only the highest grains are. The tray they lie in tips slowly
//          round. The bars roll down it, each in its own time, and when one end
//          runs against the side the bar swings round that end. Where a white
//          one goes over the black one the white lies on top, and a thin edge
//          of red stays between them.
//          (Two rough things laid on one another touch in very few places.
//          Press harder and the places hardly grow, there are more of them.
//          Those who make bearings call how much of a surface is touched at a
//          given depth its bearing area. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 825, sheet 827
// Round:   827
// ===============================
// @matrix 64x128
// @knobs Load=-1..1, Grain=0..4, Bend=0..1, Stay=0.06..1
// Buttons: K4 tap knocks the tray. From the frame it is pressed every bar is flung the other way, turns as it goes and leaves a broad pale wake that is gone in a third of a second, and the tray stays tipped to where they went. Tapped again within 1.4 seconds it does so by as much less
//
// Knob 1: Load. How hard the bars press. Down here they touch only the highest grains and are three thin lines, cracked as chalk is, on bare red. It opens halfway up. On the way to the top they sink in and broaden until white and black share the panel and hardly any red is left
// Knob 2: Grain. How rough the ground is. Down here it is polished, and the bars are ruled lines with clean edges. It opens halfway up, where they are as broad as a finger and torn like a woodcut. On the way to the top the grains grow into broken stone as long as a finger, and a bar falls apart into loose pieces
// Knob 3: Bend. How far the bars are bent. Down here they are straight. On the way up they bow and turn, and at the end each is a ring, the black one broader than the panel
// Knob 4: Stay. How long a bar can still be seen where it was. Down here it is gone at once. Four times a second each bar leaves a print, a slim line, and on the way up the prints stay longer and the bars grow as slim, until up here they stand in fans behind them, line by line, the older the paler. With K3 up they are rings drawn out into tubes

const W = 64, H = 128;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const BARS = 3, WIDE = [20, 13, 6], ROUND = [46, 34, 24]; // the black one and the two white ones: how far each presses to either side, and how broad a ring it is at the end of K3, in LEDs
const TIP = [0, 21900, 43800], ACROSS = [22, 27, 30], DOWN = [47, 58, 64]; // which way the tray tips for each, 65536 to a turn, and how hard it pulls across and down the panel, LEDs a second in a second
const SWAY = 287000, LILT = 193570, STRAY = 11474; // the tray tips round once in 15 seconds, 2^32 to a round in 1024ths of a second, and now ahead of that and now behind it, once in 22
const ARM = 24, SIDE = 27, ENDS = 56, STIFF = 11, TWIST = 240; // where a bar meets the sides of the tray: how far from its middle, how far out the sides are, how hard they throw it back, and how fast that turns it
const DRAG = 333; // a bar loses so much of its speed in a 1024th of a second, 2^18 to all of it
const CALM = 1434, FLING = [64, 88], SPIN = 3000000, LEAN = 24000, SOON = 70; // a tap: how long before the next counts in full, how fast it flings a bar across and down, how fast it turns it, how far the tray tips round, and how long the half of all that takes
const DEEP = 1024; // the pressure of a bar is looked up by how far off it is, 8 to an LED
const STAY = 2200, SOONER = 600, EVERY = 256, RUB = 320, FRESH = 56, SLIM = 49152; // how long a print stays at the top of K4, 1024 to a second, how much of that the first eighth of K4 adds to it, how long it is from one to the next, how long what a bar leaves behind right after a tap stays, how strong a mark is when it is new, 64 to all of it, and how slim K4 makes a bar, 16384 to half
const NEAR = [[150, 2111], [520, 520], [256, 256]]; // the three grounds of K2 are one stone seen from nearer or farther. How far it is on it from one LED to the next beside it and to the one below, 256 to an LED
const ROUGH = [60, 210, 256]; // and how far up and down it goes there, 256 to all the way
const PIECES = 48;
const GROUND = [240, 86, 40], MARK = [[14, 0, 12], [255, 244, 222]]; // the bare ground, and what the bar below and those above leave on it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    sway: 0, lilt: 0, calm: CALM, lean: 0, pu: new Int32Array(BARS), pv: new Int32Array(BARS), ps: new Int32Array(BARS), // what is left to come of a tap
    x: new Int32Array(BARS), y: new Int32Array(BARS), turn: new Uint32Array(BARS), u: new Int32Array(BARS), v: new Int32Array(BARS), spin: new Int32Array(BARS), // where a bar is and how fast it goes, 65536 to an LED, and how it lies, 2^24 to a turn
    bell: new Int16Array(513), press: Array.from({ length: BARS }, () => new Int16Array(DEEP)), last: new Int32Array(BARS), from: new Int32Array(BARS), fine: new Int32Array(BARS), nx: new Int32Array(BARS), ny: new Int32Array(BARS), bow: new Int32Array(BARS), ox: new Int32Array(BARS), oy: new Int32Array(BARS),
    stone: new Uint8Array(W * H), ground: new Uint8Array(W * H), seen: -1, mark: new Uint16Array(W * H).fill(65534), gone: 0, stay: 0, rub: 0, beat: 0, print: 0, rough: 0, load: 0, echo: 0, ink: new Uint32Array(130),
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
function near(s, x, y) { // the piece an LED is on, and how far it is from the middle of it, 16 to an LED. The stone has no edge: what goes out on one side comes in on the other
  for (let i = 0, best = 1 << 30; i < PIECES; i++) {
    const u = ((x - s.px[i] + 2560) & 1023) - 512, v = ((y - s.py[i] + 5120) & 2047) - 1024, d = u * u + v * v;
    if (d < best) best = d, s.of = i, s.du = u, s.dv = v;
  }
}
function split(s) { // the stone is 48 pieces, each a flat face that leans its own way
  const px = s.px = new Int32Array(PIECES), py = s.py = new Int32Array(PIECES), lx = new Int32Array(PIECES), ly = new Int32Array(PIECES), up = new Int32Array(PIECES), out = new Int16Array(W * H), many = new Uint16Array(1024);
  for (let i = 0; i < PIECES; i++) {
    const a = deal(s, 65536), g = 1475 + deal(s, 820);
    px[i] = deal(s, 1024), py[i] = deal(s, 2048), up[i] = deal(s, 2048), lx[i] = (cosine(a) * g) >> 14, ly[i] = (sine(a) * g) >> 14;
  }
  for (let n = 0; n < 2; n++) { // each moves to the middle of what it has, and then they are more of a size
    const su = new Int32Array(PIECES), sv = new Int32Array(PIECES), has = new Int32Array(PIECES);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) near(s, x * 16, y * 16), su[s.of] += s.du, sv[s.of] += s.dv, has[s.of]++;
    for (let i = 0; i < PIECES; i++) if (has[i]) px[i] = (px[i] + div(su[i], has[i])) & 1023, py[i] = (py[i] + div(sv[i], has[i])) & 2047;
  }
  let lo = 32767, hi = -32768;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    near(s, x * 16, y * 16);
    const v = clip(up[s.of] + ((lx[s.of] * s.du + ly[s.of] * s.dv) >> 6), -32768, 32767);
    out[p] = v, lo = min(lo, v), hi = max(hi, v);
  }
  // the highest grain is 255 and the lowest 0, and there are as many of one height as of any other
  const wide = hi - lo + 1;
  for (let p = 0; p < W * H; p++) many[div((out[p] - lo) * 1023, wide)]++;
  for (let i = 0, sum = 0; i < 1024; i++) { const m = many[i]; many[i] = div((2 * sum + m) * 255, 2 * W * H), sum += m; }
  for (let p = 0; p < W * H; p++) s.stone[p] = many[div((out[p] - lo) * 1023, wide)];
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
  if (hit) hard = div(s.calm * 16384, CALM), s.calm = 0, s.lean += (LEAN * hard) >> 14, s.rub = max(s.rub, (RUB * hard) >> 14);
  const lean = div(s.lean * t, t + SOON); // a tap comes in over a few frames, most of it in the first
  s.rub = max(0, s.rub - ((t * 3) >> 2)), s.lean -= lean, s.sway = (s.sway + lean * 65536) >>> 0;
  const tip = (s.sway >>> 16) + ((sine(s.lilt >>> 16) * STRAY) >> 14);
  const steps = (t >> 4) + 1;
  for (let i = 0; i < BARS; i++) {
    const c = cosine(tip + TIP[i]), d = sine(tip + TIP[i]), gx = (c * ACROSS[i]) >> 6, gy = (d * DOWN[i]) >> 6; // 256 to an LED a second in a second
    const to = tip + TIP[i] + s.lean, more = (p, now, want) => p + ((want - now - p) >> 14) * hard; // up to that fast, however often it is tapped
    if (hit) s.pu[i] = more(s.pu[i], s.u[i], cosine(to) * FLING[0] * 4), s.pv[i] = more(s.pv[i], s.v[i], sine(to) * FLING[1] * 4), s.ps[i] = more(s.ps[i], s.spin[i], s.spin[i] < 0 ? -SPIN : SPIN);
    const pu = div((s.pu[i] >> 6) * t, t + SOON) << 6, pv = div((s.pv[i] >> 6) * t, t + SOON) << 6, ps = div((s.ps[i] >> 6) * t, t + SOON) << 6;
    s.pu[i] -= pu, s.pv[i] -= pv, s.ps[i] -= ps, s.u[i] += pu, s.v[i] += pv, s.spin[i] += ps;
    for (let n = 0, gone = 0; n < steps; n++) {
      const h = div(t * (n + 1), steps) - gone;
      gone += h;
      // a bar rolls across itself and hardly slides along itself
      const a = s.turn[i] >>> 8, nx = cosine(a), ny = sine(a), f = (gx * nx + gy * ny) >> 14, g = (((gx * -ny + gy * nx) >> 14) * 90) >> 8;
      let fx = (f * nx - g * ny) >> 14, fy = (f * ny + g * nx) >> 14, w = 0;
      for (let e = -1; e < 2; e += 2) { // the sides of the tray throw an end back
        const x = (s.x[i] >> 8) - ((e * ARM * ny) >> 6), y = (s.y[i] >> 8) + ((e * ARM * nx) >> 6), ox = clip(abs(x) - SIDE * 256, 0, 5120) * STIFF, oy = clip(abs(y) - ENDS * 256, 0, 5120) * STIFF;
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
  const rest = 16384 - k4, echo = ((16384 - ((rest * rest) >> 14)) * (SLIM >> 7)) >> 7; // and so does K4
  const full = up1 < 0 ? 3000 + ((1588 * low1) >> 14) : 4588 + ((3686 * up1) >> 14), broad = ((up1 < 0 ? 1400 + ((2696 * low1) >> 14) : 4096 + ((4506 * up1) >> 14)) * (16384 - ((k3 * 2458) >> 14))) >> 14; // 4096 takes every grain, and 4096 is as broad as it opens
  const wider = k2 < 8192 ? 1640 + ((k2 * 2456) >> 13) : 4096 + ((k2 - 8192) >> 3), fewer = k2 < 8192 ? 4096 : 4096 - ((k2 - 8192) >> 4); // on rough ground a bar touches farther out and not everywhere
  const load = (full * fewer) >> 12;
  const bent = (k3 * (24576 - (k3 >> 1))) >> 14;
  s.load = load, s.echo = echo, s.stay = (STAY * k4 + SOONER * min(k4 * 8, 16384)) >> 14, s.gone = min(8191, s.gone + t), s.beat += t;
  if (s.beat >= EVERY) s.beat %= EVERY, s.print = 1;
  s.rough = k2 < 8192 ? ROUGH[0] + (((ROUGH[1] - ROUGH[0]) * k2) >> 13) : ROUGH[1] + (((ROUGH[2] - ROUGH[1]) * (k2 - 8192)) >> 13);
  for (let i = 0; i < BARS; i++) {
    const a = (s.turn[i] >>> 8) + ((bent * 10923) >> 14), nx = cosine(a), ny = sine(a), bow = div(bent * 4, ROUND[i]), out = (ROUND[i] * bent) >> 6; // bow: how far it bends in an LED, 65536 to one. out: the middle of a ring stays where the middle of the bar was
    s.nx[i] = nx, s.ny[i] = ny, s.bow[i] = bow, s.ox[i] = (s.x[i] >> 8) + ((nx * out) >> 14), s.oy[i] = (s.y[i] >> 8) + ((ny * out) >> 14);
    // An LED knows only the square of how far it is from the middle of a ring, less that of the ring. In the list this is turned into how far it is from the bar
    const r = (((WIDE[i] * broad) >> 4) * wider) >> 12, reach = (r * 5530) >> 12, far = reach + ((((reach * bow) >> 12) * reach) >> 13), ring = bow ? div(16777216, bow) : 1 << 30; // 256 to an LED
    const low = reach < ring ? reach - ((((reach * bow) >> 12) * reach) >> 13) : ring >> 1, all = far + low;
    let fine = 5;
    while (all >> fine >= DEEP - 2) fine++;
    s.fine[i] = fine + 8, s.from[i] = low;
    const list = s.press[i], last = all >> fine, per = div(24838144, r);
    let d = -min(reach, ring); // the whole way in, or only to the middle of the ring
    for (let j = 0; j <= last; j++) {
      const want = (j << fine) + (1 << fine >> 1) - low;
      d += div((want - d - ((((d * bow) >> 12) * d) >> 13)) * 4096, max(512, 4096 + ((d * bow) >> 12)));
      const p = (s.bell[min(512, (abs(d) * per) >> 16)] * load) >> 12;
      list[j] = max(0, p + (((p - load) * echo) >> 14)); // K4 leaves it only its core
    }
    s.last[i] = last;
  }
  if (k2 !== s.seen) s.seen = k2, lay(s, k2);
}
function lay(s, k2) { // the ground under each LED. Between two of the three it is some of one and some of the other, and then set out again so that there are as many of one height as of any other
  const z = k2 < 8192 ? 0 : 1, f = clip((k2 - z * 8192) >> 5, 1, 255), g = 256 - f, less = min(f, g), more = max(f, g), even = new Uint8Array(256), { stone, ground } = s;
  for (let i = 0; i < 256; i++) {
    const v = i < 128 ? i : 255 - i, w = v <= less ? div(v * v * 128, less * more) : div((v * 2 - less) * 128, more);
    even[i] = clip(i < 128 ? w : 255 - w, 0, 255);
  }
  const [ax, ay] = NEAR[z], [bx, by] = NEAR[z + 1];
  for (let y = 0, p = 0; y < H; y++) {
    const ad = (y - 64) * ay + 16384, bd = (y - 64) * by + 16384, ar = (ad >> 8 & 127) * W, br = (bd >> 8 & 127) * W;
    for (let x = 0, a = 8192 - 32 * ax, b = 8192 - 32 * bx; x < W; x++, p++, a += ax, b += bx) { // past the edge of the stone it comes again with every grain at another height
      const i = stone[ar + (a >> 8 & 63)] + (ad >> 15) * 97 + (a >> 14) * 75 & 255, j = stone[br + (b >> 8 & 63)] + (bd >> 15) * 97 + (b >> 14) * 75 & 255;
      ground[p] = even[(i * g + j * f) >> 8];
    }
  }
}

export function draw(display, params) {
  const s = params.st, { press, ground, mark, ink, gone, rub, rough } = s, [pa, pb, pc] = press, [sa, sb, sc] = s.fine, [la, lb, lc] = s.last, [wa, wb, wc] = s.bow;
  const f = new Int32Array(3), g = new Int32Array(3);
  const all = rub > 0, print = s.print && !all, whole = (SLIM >> 14) + 1, less = (s.load * (SLIM - s.echo)) >> 14, by = div(268435456, 16384 + s.echo); // after a tap a bar leaves all of itself behind and not only prints
  const stay = s.stay + RUB, fade = div(FRESH * 65536, max(s.stay, RUB)); // a mark pales all the time it stays, so the bars stand out from what they left
  s.gone = s.print = 0;
  for (let y = 0, o = 0; y < H; y++) {
    for (let i = 0; i < 3; i++) {
      const u = -8064 - s.ox[i], v = y * 256 - 16256 - s.oy[i], p = u >> 3, q = v >> 3;
      f[i] = ((s.nx[i] * u + s.ny[i] * v) >> 6) + ((((p * p + q * q) >> 8) * s.bow[i]) >> 3) + s.from[i] * 256, g[i] = s.nx[i] * 4 + ((s.bow[i] * (u + 128)) >> 8);
    }
    let [fa, fb, fc] = f, [ga, gb, gc] = g;
    for (let x = 0; x < W; x++, o++) {
      const i = fa >> sa, j = fb >> sb, k = fc >> sc, h = 2048 + (((ground[o] * 2 - 255) * rough) >> 5);
      const p = i >= 0 && i <= la ? pa[i] : 0, q = j >= 0 && j <= lb ? pb[j] : 0, r = k >= 0 && k <= lc ? pc[k] : 0;
      const a = q + r, c = min(p, 4740 - a * 2), w = a + h - 4096, b = c - h, on = w > b ? 1 : 0, n = clip(((on ? w : b) * 7) >> 6, 0, 64); // what touches it now, and how well. Near a white one the black one lets go
      let m = mark[o], of = m & 1, age = min(32767, (m >> 1) + gone), fresh = all && n > 32; // what touched it last, and how long ago
      if (fresh) of = on;
      if (print) { // a bar prints as slim as it is at the top of K4, wherever K4 is, so that K4 finds what was printed before it was turned
        const d = max(0, ((q * whole - less) * by) >> 14) + max(0, ((r * whole - less) * by) >> 14), e = min(max(0, ((p * whole - less) * by) >> 14), 4740 - d * 2), up = d + h - 4096, down = e - h;
        if (max(up, down) > 292) fresh = true, of = up > down ? 1 : 0;
      }
      if (fresh) age = RUB - rub;
      mark[o] = age * 2 + of;
      const keep = clip(((stay - age) * fade) >> 16, 0, 64), t = ink[n >= keep ? on * 65 + n : of * 65 + keep];
      display.setPixel(x, y, t >>> 16, (t >> 8) & 255, t & 255);
      fa += ga, ga += wa, fb += gb, gb += wb, fc += gc, gc += wc;
    }
  }
}
