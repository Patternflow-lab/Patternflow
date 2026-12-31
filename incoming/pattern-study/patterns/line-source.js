// ===== Patternflow pattern =====
// Title:   Line Source
// Family:  line-source
// Idea:    Two long lamps hang in front of a white wall, one the colour of
//          apricot and one deep blue. Between them and the wall hang three
//          broad hoops, larger than the panel, that are never seen. All there
//          is to see is their shadows. Where both lamps reach the wall it is
//          white. Where a hoop stands in the way of one, the colour of the
//          other is left, and where it stands in the way of both the wall is
//          black. A lamp that is a line does not throw one kind of shadow.
//          Where the rim runs along the lamp the edge comes out as sharp as a
//          cut, and as the rim bends away from it the same edge melts. The
//          hoops and the two lamps turn against each other on one twisted
//          cord, so the sharp places run along the rims.
//          (The penumbra of a line source. For every line that runs with the
//          lamp, how long a piece of it lies inside the hoop, and how much of
//          the lamp that hides. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 803, sheet 805
// Round:   805
// ===============================
// @matrix 64x128
// @knobs Tube=-1..1, Broad=0..4, Bend=-1..1, Lift=-1..1
// Buttons: K1 tap knocks the two lamps apart, and they swing back
//
// Knob 1: Tube. How long the lamps are. Down here they are two points, and every shadow is cut with a knife. On the way up each is drawn out of one of its ends, so the shadows slide as they melt, and up there an edge is sharp only where it runs along a lamp
// Knob 2: Broad. How broad the hoops are. Down here they are thin wires, and the wall is white with a few coloured threads on it. On the way up they turn a little as they broaden, and up there each is half as broad as the panel and the colours are left in the gaps between black
// Knob 3: Bend. How far the hoops are bent. Down here they are so large that they are straight, and cross as beams. As it opens they are wide arcs, and up there one has closed into a ring round the middle and the other two have drawn back to the corners
// Knob 4: Lift. How far off the wall the hoops hang. Down here they lie on it, both lamps throw the same shadow and the picture is black on white. The further they come away, the further the two shadows part, and all of it turns to colour
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, -1], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 3, STEP = 8; // the hoops, and how long a step of the turning is, 1024 to a second
const HOOP = [ // where each lies as it opens: which way from the middle in degrees, how many LEDs off its band is there, how large it is round, half how broad its band is, 256 to an LED, and how far off the wall it hangs, 256 to where the lamps hang twice as far
  [175, 14, 62, 2816, 150], [-18, 20, 70, 2560, 256], [80, 34, 62, 1536, 90],
];
const CLOSED = [[-22, 38, 1700], [28, 42, 1500], [42, 42, 1300]]; // and with K3 up: how far off and how large, and then half how broad
const FLAT = 1000; // how large they are with K3 down, so large that they are straight
const LONG = [150, 3900, 7000]; // half how long a lamp is with K1 down and half way, 256 to an LED on the wall behind a hoop as far off as can be, and how much K1 adds from there
const PULL = [12500, 12500]; // how far its middle goes along it on the way, since a lamp is drawn out of one of its ends
const SLIDE = 1200; // and how much further than that at the top, 4096 to as far again
const LIFT = 760; // how much further off the wall K4 takes them from where it opens, 256 to as far again
const THIN = 420, FULL = 2000; // half how broad a band is at the least, and how much K2 adds to it on the way up
const WIRE = [77, 200, 1400]; // with K2 down it is this much of the lamp's half shadow, and at most this much of what it opens as, 256 to all, and the lamps are drawn in to this much of their length, 4096 to all, so that they never melt a wire away
const OUT = 180; // and how much of that goes to the side away from the middle of the panel, 256 to all of it
const ROLL = 4500; // and how far the hoops turn on the way there, 65536 to a turn, so that the gaps between them are never the same
const SKEW = [420, -430, 400]; // how far the hole of each lies to one side, 256 to half its breadth, so that the band swells and runs out to a point. At 512 it would be shut there
const HANG = [[-16, 9], [16, -9]]; // where the two lamps hang, in LEDs from the middle
const TURN = [6144, 14000], TWIST = [34, 80, 120, 50], KEEP = [3000, 340]; // which way the lamps lie to begin with, 65536 to a turn. How stiff the cord is above the hoops, down to the first lamp, on to the second and below it. How much goes on in the turning and in the swinging
const SWING = [1130, 760, 910, 640]; // how quickly each lamp swings from side to side and up and down
const KNOCK = [27000, 270000, 2600, 380, 32]; // what a tap adds in a step to how fast the lamps turn and to how fast they part, how hard they are drawn back, how soon it dies down, and how many steps the tap lasts
const SHARP = 140; // half the least an edge is soft, 256 to an LED, so that it moves on from one LED to the next without a jump
const INK = [ // how the light of each lamp comes up from nothing, 255 to all of it
  [[0, 0, 0, 0], [40, 0, 0, 0], [110, 220, 36, 52], [255, 255, 196, 132]],
  [[0, 0, 0, 0], [40, 0, 0, 0], [110, 26, 30, 190], [255, 62, 104, 250]],
];
const MID = 296, SPAN = 592; // quarters of an LED across the panel from corner to corner, whichever way a lamp lies
const EDGE = 2048; // room on either side of the table of how much is hidden, so that an LED can ask far past either end of a lamp

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999, push: 0, apart: 0, fly: 0,
    a: new Int32Array(N), d: new Int32Array(N), q: new Int32Array(3), w: new Int32Array(3), x: new Int32Array(4), v: new Int32Array(4),
    off: new Int32Array(N), big: new Int32Array(N), half: new Int32Array(N), far: new Int32Array(N), near: new Int32Array(N), long: 0, pull: 0, roll: 0,
    sum: new Int32Array(257), hid: new Int32Array(2 * EDGE + 257), fine: -1, arch: new Int32Array(1026), tone: new Uint32Array(512), edge: [0, 1, 2, 3].map(() => new Int32Array(SPAN)), lit: [new Int32Array(W * H), new Int32Array(W * H)],
  };
  for (let o = 0; o < 2; o++) for (let i = 0, a = 0; i < 256; i++) {
    const v = min(255, (i * root(i * 257)) >> 8);
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[256 * o + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (10 * z - 10);
  }
  let all = 0; // how much of a lamp is hidden, by how far along it an edge has come. It dims towards its ends
  for (let i = 0; i < 256; i++) s.sum[i] = all, all += 1024 - ((768 * ((i - 128) * (i - 128))) >> 14);
  s.sum[256] = all;
  for (let i = 0; i <= 256; i++) s.sum[i] = div(s.sum[i] * 255, all);
  s.hid.fill(255, EDGE);
  for (let i = 0; i <= 1024; i++) s.arch[i] = root((1048576 - i * i) * 1024); // half a circle, 32768 high
  // each time it is switched on they hang the other way round or not, and a little off their places
  const fx = deal(s, 2), fy = deal(s, 2);
  for (let i = 0; i < N; i++) {
    let a = div(HOOP[i][0] * 65536, 360) + deal(s, 2184) - 1092;
    if (fx) a = 32768 - a;
    if (fy) a = -a;
    s.a[i] = a, s.d[i] = deal(s, 1536) - 768;
  }
  s.q[0] = (deal(s, 2400) - 1200) * 1024, s.q[1] = (3200 + deal(s, 2600)) * 1024, s.q[2] = -(2000 + deal(s, 2600)) * 1024, s.w[0] = deal(s, 2) ? 800000 : -800000, s.w[1] = 700000, s.w[2] = -900000;
  for (let i = 0; i < 4; i++) s.x[i] = (deal(s, 25) - 12) * 65536, s.v[i] = (deal(s, 2) ? 9 : -9) * 65536;
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

const rush = (v) => (v * (4096 + v)) >> 13; // from 0 to 4096, and three times as fast at the end as at the start

function tune(s) { // what the four knobs come to
  const a = s.k[0] >> 4, b = s.k[1] >> 6, o = s.k[2] >> 4, c = s.k[3] >> 4; // -4096..4096, 0..4096, and both others like the first
  const u = a + 4096, up = max(0, a), dn = c + 4096, on = max(0, c), shut = max(0, o), more = max(0, b - 2048); // each sets off at once from where it opens
  s.long = a < 0 ? LONG[0] + (((LONG[1] - LONG[0]) * u) >> 12) : LONG[1] + ((LONG[2] * up) >> 12);
  if (b < 2048) s.long = (s.long * (WIRE[2] + (((4096 - WIRE[2]) * b) >> 11))) >> 12;
  s.pull = a + ((((up * up) >> 12) * SLIDE) >> 12), s.roll = (more * ROLL) >> 11;
  const lift = c < 0 ? dn : 4096 + ((LIFT * rush(on)) >> 8);
  for (let i = 0; i < N; i++) {
    const e = HOOP[i], z = CLOSED[i], g = (e[4] * lift) >> 12, bent = div(4194304, e[2]), to = div(4194304, o < 0 ? FLAT : z[1]); // how much it bends, 4194304 to a hoop an LED large
    const w = e[3] + (((z[2] - e[3]) * shut) >> 12);
    s.far[i] = g, s.near[i] = (e[4] * (c < 0 ? lift : 4096 + ((lift - 4096) >> 3))) >> 12;
    s.big[i] = div(1073741824, bent + (((to - bent) * mag(o)) >> 12)); // 256 to an LED
    s.off[i] = e[1] * 256 + (((z[0] - e[1]) * shut) >> 4) + s.d[i];
    const thin = min((w * WIRE[1]) >> 8, max(THIN, (((s.near[i] * s.long) >> 8) * WIRE[0]) >> 8));
    s.half[i] = b < 2048 ? thin + (((w - thin) * b) >> 11) : w + ((FULL * more) >> 11);
    s.off[i] += ((s.half[i] - w) * OUT) >> 8;
  }
}

function step(s) { // the hoops and the two lamps turn on one cord, and each lamp swings on its own
  if (s.push) s.push--, s.w[1] += KNOCK[0], s.w[2] -= KNOCK[0], s.fly += KNOCK[1];
  s.fly -= ((s.apart >> 6) * KNOCK[2] + (s.fly >> 6) * KNOCK[3]) >> 7, s.apart += s.fly >> 7; // knocked apart, they come back at once
  const a = s.q[0] >> 10, b = s.q[1] >> 10, c = s.q[2] >> 10, hold = (b - a) * TWIST[1], tie = (c - b) * TWIST[2]; // how hard each cord is wound
  s.w[0] += ((hold >> 3) - a * TWIST[0]) >> 7; // the hoops are eight times as heavy to turn as a lamp
  s.w[1] += (tie - hold) >> 7, s.w[2] -= (tie + c * TWIST[3]) >> 7;
  let e = 0;
  for (let i = 0; i < 3; i++) { const w = s.w[i] >> 14, q = s.q[i] >> 14; e += (((w * w) >> 4) + ((q * q) >> 6)) << (i ? 0 : 2); }
  const slow = clip(KEEP[0] - e, -5000, 200); // they lose and gain a little, so they never stop and never wind up
  for (let i = 0; i < 3; i++) s.w[i] += ((s.w[i] >> 12) * slow) >> 11, s.q[i] += s.w[i] >> 7;
  for (let i = 0; i < 4; i++) {
    s.v[i] -= ((s.x[i] >> 10) * SWING[i]) >> 7;
    const v = s.v[i] >> 12, x = s.x[i] >> 12;
    s.v[i] += ((s.v[i] >> 10) * clip(KEEP[1] - ((v * v + ((x * x * SWING[i]) >> 10)) >> 8), -500, 60)) >> 7, s.x[i] += s.v[i] >> 7;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true;
  }
  s.on = 1;
  if (moved) tune(s);
  if (input && input.btnPressed && input.btnPressed[0] && s.rest > 500) s.rest = 0, s.push = KNOCK[4];
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

function shade(s, to, cx, cy, hx, hy, ux, uy, big, half, long) { // what one lamp loses to one hoop round cx, cy, its hole round hx, hy, with the lamp lying along ux, uy
  const E = s.edge, C = s.hid, D = EDGE;
  let r = div(8388608, long), fine = 0; // how much of a lamp's length an LED is, 256 to all of it, and halved until the panel fits in the table
  while (r > 3600 << fine) fine++;
  r >>= fine;
  if (s.fine !== fine) { // the way from none of the lamp hidden to all of it
    s.fine = fine;
    for (let i = 0; i < 256; i++) C[D + i] = s.sum[min(256, i << fine)];
  }
  const sx = wide(ux, r, 6), sy = wide(uy, r, 6), mx = -16 * uy, my = 16 * ux; // how far along the lamp and how far across it one LED more takes it
  const S = ((63 * mag(sx)) >> 17) + ((127 * mag(sy)) >> 17) + 2, U = 256 >> fine, base = U >> 1, nc = wide(cy, ux, 14) - wide(cx, uy, 14);
  const reach = ((63 * mag(mx)) >> 17) + ((127 * mag(my)) >> 17) + 2, from = max(MID - reach, ((nc + 18912 - big - half) >> 6) + 1), till = min(MID + reach, (nc + 18975 + big + half) >> 6);
  if (from >= till) return;
  let hi = -EDGE, lo = EDGE, up = -EDGE, dn = EDGE;
  for (let z = 0; z < 2; z++) { // along every line that runs with the lamp, where it comes to the hoop and where it leaves it: the outer rim, and then the inner
    const R = z ? big - half : big + half, one = R < 64 ? 0 : Math.floor(1099511627776 / R), p = E[2 * z], q = E[2 * z + 1];
    const x = z ? hx : cx, y = z ? hy : cy, n0 = wide(y, ux, 14) - wide(x, uy, 14), sc = wide(x, ux, 14) + wide(y, uy, 14);
    for (let i = from & ~1; i <= till; i += 2) {
      const n = mag(64 * i - 18912 - n0), in_ = R - n;
      let h = 0;
      if (one && in_ > 0) {
        const t = wide(n, one, 24), e = t >> 6;
        h = wide(s.arch[e] + (((s.arch[e + 1] - s.arch[e]) * (t & 63)) >> 6), R, 15);
        if (in_ < 256) h = min(h, (long * in_) >> 8);
      }
      p[i] = clip(base + wide(sc + h, r, 16), -S, U + S), q[i] = clip(base + wide(sc - h, r, 16), -S, U + S);
      if (z) lo = min(lo, p[i]), up = max(up, q[i]); else hi = max(hi, p[i]), dn = min(dn, q[i]);
    }
    for (let i = from | 1; i < till; i += 2) p[i] = (p[i - 1] + p[i + 1]) >> 1, q[i] = (q[i - 1] + q[i + 1]) >> 1; // every second line is halfway between its neighbours
  }
  for (let i = from; i < till; i++) { // rounding must not carry the hole past the rim: less than nothing hidden would come out black
    const p = E[0][i], q = E[1][i];
    E[2][i] = clip(E[2][i], q, p), E[3][i] = clip(E[3][i], q, p);
  }
  const far = hi + S > 0 && lo - S < U, near = up + S > 0 && dn - S < U; // which of its two sides comes near the panel
  if (!far && !near) return;
  const [p, q, m, n] = E, a0 = -((63 * sx) >> 1) - ((127 * sy) >> 1), b0 = MID * 65536 - ((63 * mx) >> 1) - ((127 * my) >> 1), least = from * 65536, most = till * 65536;
  for (let y = 0; y < H; y++) {
    let b = b0 + y * my, x = 0, end = W;
    if (mx > 0) x = b < least ? div(least - b + mx - 1, mx) : 0, end = b < most ? min(W, div(most - b + mx - 1, mx)) : 0;
    else if (mx < 0) x = b >= most ? div(b - most, -mx) + 1 : 0, end = b >= least ? min(W, div(b - least, -mx) + 1) : 0;
    else if (b < least || b >= most) end = 0;
    let a = a0 + y * sy + x * sx, o = y * W + x;
    for (b += x * mx; x < end; x++, a += sx, b += mx, o++) {
      const i = b >> 16, c = D - (a >> 16);
      let h = 0;
      if (far) h += C[p[i] + c] - C[m[i] + c];
      if (near) h += C[n[i] + c] - C[q[i] + c];
      to[o] = (to[o] * (256 - h - (h >> 7)) + 128) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st, away = (s.apart + (s.fly >> 10) * s.left) >> 8, round = ((s.q[0] + (s.w[0] >> 10) * s.left) >> 8) - s.roll;
  for (let k = 0; k < 2; k++) {
    const turn = ((s.q[k + 1] + (s.w[k + 1] >> 10) * s.left) >> 8) + TURN[k], ux = sine(turn + 16384), uy = sine(turn);
    const lx = ((s.x[2 * k] + (s.v[2 * k] >> 10) * s.left) >> 8) + ((away * HANG[k][0]) >> 4), ly = ((s.x[2 * k + 1] + (s.v[2 * k + 1] >> 10) * s.left) >> 8) + ((away * HANG[k][1]) >> 4);
    s.lit[k].fill(255);
    for (let i = 0; i < N; i++) {
      const g = s.far[i], a = s.a[i] + round, D = s.off[i] + s.big[i], fx = sine(a + 16384), fy = sine(a), skew = (s.half[i] * SKEW[i]) >> 8;
      const drawn = (s.near[i] * ((PULL[k] * s.pull) >> 12)) >> 8;
      const cx = wide(fx, D, 14) + wide(ux, drawn, 14) - g * HANG[k][0] - ((s.near[i] * lx) >> 8), cy = wide(fy, D, 14) + wide(uy, drawn, 14) - g * HANG[k][1] - ((s.near[i] * ly) >> 8); // where the middle of its shadow lies
      shade(s, s.lit[k], cx, cy, cx - ((fy * skew) >> 14), cy + ((fx * skew) >> 14), ux, uy, s.big[i], s.half[i], max(SHARP, (s.near[i] * s.long) >> 8));
    }
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const t = s.tone[s.lit[0][o]] + s.tone[256 + s.lit[1][o]];
    display.setPixel(x, y, min(255, t & 1023), min(255, (t >> 10) & 1023), min(255, (t >> 20) & 1023));
  }
}
