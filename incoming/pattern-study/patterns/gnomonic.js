// ===== Patternflow pattern =====
// Title:   Gnomonic
// Family:  gnomonic
// Idea:    One small lamp burns inside a tube, in front of a black wall. The
//          tube has slots cut round it, some broad and some as fine as a
//          thread, and all there is to see is the light that gets out through
//          them. A ring round the tube lets out a cone, and a wall cuts a cone
//          in an ellipse, a parabola or a hyperbola, so what was cut straight
//          comes out bent, small and white where the lamp is nearest and
//          larger and dimmer the further out it lands. One end of the tube is
//          turned all the time and the other is held by a brake. It winds up,
//          the brake slips, and the turn it was owed runs back along it. The
//          wall can be pleated like a folding screen, and then the light breaks
//          at every crease.
//          (A point source through a slotted shell onto a plane, which is the
//          gnomonic projection of the slots, and the torsional wave of a tube
//          that sticks and slips. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 804, sheet 806
// Round:   806
// ===============================
// @matrix 64x128
// @knobs Near=-1..1, Cut=0..4, Lean=0..1, Fold=0..1
// Buttons: K2 tap twists the tube in the middle, and the twist runs out to both ends
//
// Knob 1: Near. How near the wall the lamp is. Down here it is far off, and a few broad bars of light lie almost straight across the panel. The nearer it comes the more of the tube the wall catches, and up there everything has drawn together round one spot and flies out from it in long blades
// Knob 2: Cut. How the tube is cut. Down here every slot runs the whole length of it, and a straight slot throws a straight ray. On the way up they break into short slots that lie round it, and up there each is a ring with one gap in it and the wall is all curves
// Knob 3: Lean. How far the tube leans to the wall. Down here it hangs along it and the curves open outwards. On the way up it swings round and points its end at the wall, and up there every curve closes round that end
// Knob 4: Fold. How deep the wall is folded. Down here it is flat. On the way up it is pleated like a folding screen, and up there every line of light breaks at every crease and the whole wall goes in zigzags
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const ROWS = 18, CELLS = 5, KNOTS = 2 * ROWS + 1; // rings of slots from one end of the tube to the other, slots round a ring, and the places along it whose turn is known
const FAR = 6656, OFF = 11264, CLOSE = 486; // how far the lamp is from the wall, 256 to an LED, how much K1 adds to that on the way down, and by how much it is divided on the way up, 256 to once
const LEAST = 5120; // the light does not gather closer than this, 256 to an LED
const LEAN = [2086, 7000]; // how far the tube leans, 65536 to a turn, and how much K3 adds
const FOLD = [2900, 28000, 400]; // which way across the wall its pleats go, 65536 to a turn, how many of them there are to an LED, 262144 to one, and how far forward a crease comes with K4 up, 1024 to as far as the lamp is
const HANG = [[5632, 1792, 1369], [18432, 2816, 997]]; // where in front of the wall the lamp hangs, how far it sways, 256 to an LED, and how quickly, 65536 to a turn in a second
const ROLL = [4380, 900, 12000]; // which way across the wall the tube lies, how far it is pulled round by its own twist, and how far K3 swings it
const TURN = 35036, TIE = 47, LOSS = 205; // the end that is driven, 67108864 to a turn in a step, how stiff the tube is to a twist, 1024 to all of it at once, and how much of it dies away, 65536 to all
const GRIP = 801000, SLACK = 80100, RUN = 171, CATCH = 50050; // how much twist the brake holds, how much is left when it runs freely, how quickly it runs, 1024 to all of that in a step, and how slow it must be to be caught again
const KNOCK = [285000, 64]; // how quickly a tap turns the middle of the tube, 67108864 to a turn in a step, and for how many steps it does. However often it is tapped it goes no quicker
const STEP = 8; // 1024 to a second
const INK = [[0, 0, 0, 0], [13, 0, 26, 24], [61, 16, 110, 50], [122, 170, 200, 10], [180, 255, 236, 90], [238, 255, 253, 236], [255, 255, 255, 246]]; // the light, from none to all of it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, time: 0, rest: 999, push: 0, slip: 0, far: 0,
    q: new Int32Array(KNOTS), v: new Int32Array(KNOTS), pull: 0,
    hyp: new Int32Array(2049), atan: new Int32Array(2049), low: new Int32Array(2049), high: new Int32Array(2049), fall: new Int32Array(2048), soft: new Int32Array(2048), tone: new Uint32Array(257),
    long: new Int32Array(ROWS * CELLS), broad: new Int32Array(ROWS), ring: new Int32Array(ROWS), start: new Int32Array(ROWS), hl: new Int32Array(ROWS * CELLS), ht: new Int32Array(ROWS), off: new Int32Array(ROWS),
    turn: new Int32Array(KNOTS + 1), thin: new Int32Array(KNOTS + 1),
  };
  for (let i = 0, a = 0; i <= 256; i++) {
    while (a < INK.length - 2 && min(255, i) > INK[a + 1][0]) a++;
    const c = INK[a], e = INK[a + 1];
    for (let z = 1; z < 4; z++) s.tone[i] |= (c[z] + div((e[z] - c[z]) * (min(255, i) - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  // 2048 to one: how long the third side is when one is one and the other this, 16384 to one, the angle, 8192 to an eighth of a turn, and how far along the tube that is, 1024 to a ring of slots
  for (let i = 0; i <= 2048; i++) s.hyp[i] = root((4194304 + i * i) * 64);
  let all = 0, long = 0;
  for (let i = 0; i < 2048; i++) { const h = (s.hyp[i] + s.hyp[i + 1]) >> 1; s.atan[i] = all, s.low[i] = wide(long, 1747627, 36), all += div(1073741824, (h * h) >> 14), long += div(1073741824, h); }
  s.atan[2048] = all, s.low[2048] = wide(long, 1747627, 36);
  const eighth = div(2147483647, all >> 13);
  for (let i = 0; i <= 2048; i++) s.atan[i] = min(8192, wide(s.atan[i], eighth, 31));
  s.high[2048] = s.low[2048];
  for (let i = 2047; i >= 0; i--) { if (i > 300) long += div(div(2147483647, (s.hyp[i] + s.hyp[i + 1]) >> 1) * 2048, 2 * i + 1); s.high[i] = min(20000, wide(long, 1747627, 36)); }
  for (let i = 0; i < 2048; i++) { // 64 to as far out as the lamp is off the wall: how much light is left there, and how much sharper an edge is than it would be
    const r = root((64 + i) * 1048576), t = root(r * 65536); // 8192 and 23170 at the foot
    s.fall[i] = div(div(1073741824, r) * 45, t), s.soft[i] = div(t * 64, 23170);
  }
  for (let i = 0; i < ROWS; i += 3) { // of every three rings of slots one is broad, one is narrow and one is a thread
    const a = i === 9 ? 0 : deal(s, 3), b = (a + 1 + deal(s, 2)) % 3; // and the one in front of the lamp is broad
    s.broad[i] = CUT[a], s.broad[i + 1] = CUT[b], s.broad[i + 2] = CUT[3 - a - b];
  }
  for (let i = 0; i < ROWS; i++) {
    s.ring[i] = 62 + deal(s, 200), s.start[i] = deal(s, 13107) - 6553;
    for (let j = 0; j < CELLS; j++) s.long[i * CELLS + j] = 860 + deal(s, 1000);
  }
  s.time = deal(s, 65536) * 16;
  for (let i = 0; i < KNOTS; i++) s.v[i] = TURN;
  for (let i = 1500 + deal(s, 700); i > 0; i--) step(s);
}
const CUT = [317, 113, 36]; // half how much of its ring a slot takes up along the tube, 1024 to all

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const blend = (a, b, t) => a + (((b - a) * t) >> 12);

function tune(s) { // how the slots are cut, as K2 stands
  const q = s.k[1] >> 5; // 8192 at the top, and 4096 where it opens
  for (let i = 0; i < ROWS; i++) {
    const t = q < 4096 ? q : q - 4096;
    s.ht[i] = q < 4096 ? blend(1100, s.broad[i], min(4096, t * 2 - ((t * t) >> 12))) : blend(s.broad[i], s.ring[i], t);
    s.off[i] = (s.start[i] * min(4096, 2 * q)) >> 12;
    for (let j = i * CELLS; j < (i + 1) * CELLS; j++) s.hl[j] = q < 4096 ? blend(400, s.long[j], t) : blend(s.long[j], (j + 2 * i) % CELLS ? 2900 : 1700, t); // and at the top a ring has one gap left in it
  }
}

function step(s) { // one end of the tube is driven and the other is held by a brake that slips
  const q = s.q, v = s.v, E = KNOTS - 1;
  if (s.push) { s.push--; for (let i = -4; i <= 4; i++) { const to = div(KNOCK[0] * (25 - i * i), 25), at = E / 2 + i; if (v[at] < to) v[at] += (to - v[at]) >> 2; } }
  let was = q[0];
  for (let i = 1; i < E; i++) { const now = q[i]; v[i] += ((((was - now) | 0) + ((q[i + 1] - now) | 0)) * TIE) >> 10, v[i] -= ((v[i] - TURN) * LOSS) >> 16, was = now; }
  const pull = (q[E - 1] - q[E]) | 0;
  if (!s.slip && pull > GRIP) s.slip = 1;
  if (s.slip) { v[E] = ((pull - SLACK) * RUN) >> 10; if (v[E] < CATCH) s.slip = 0; }
  if (!s.slip) v[E] = 0;
  v[0] = TURN;
  for (let i = 0; i <= E; i++) q[i] = (q[i] + v[i]) | 0;
  s.pull += (((pull >> 4) - s.pull) * 20) >> 10;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625, s.rest = min(999, s.rest + t), s.time = (s.time + t) & 67108863;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true;
  }
  s.on = 1;
  if (moved) tune(s);
  if (input && input.btnPressed && input.btnPressed[1] && s.rest > 350) s.rest = 0, s.push = KNOCK[1];
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

export function draw(display, params) {
  const s = params.st, a = s.k[0] >> 4;
  const D = a < 0 ? FAR + ((OFF * -a) >> 12) : div(FAR * 256, 256 + ((CLOSE * a) >> 12)), R = max(D, LEAST);
  const [fx, fy] = HANG.map(([at, by, how], i) => at + ((by * sine((wide(s.time, how, 10) + 16384 * i) & 65535)) >> 14));
  const roll = ROLL[0] + ((ROLL[1] * s.pull) >> 15) + ((ROLL[2] * (s.k[2] >> 4)) >> 12), lean = LEAN[0] + ((LEAN[1] * (s.k[2] >> 4)) >> 12);
  const cr = sine(roll + 16384), sr = sine(roll), cl = sine(lean + 16384), sl = sine(lean);
  for (let i = 0; i < KNOTS; i++) s.turn[i] = ((s.q[i] + ((s.v[i] * s.left) >> 3)) >> 10);
  for (let i = 0; i < KNOTS; i++) { // where the tube is twisted a slot lies aslant, and is thinner for it
    const d = clip(((s.turn[min(KNOTS - 1, i + 1)] - s.turn[max(0, i - 1)]) << 16) >> 16, -16000, 16000), e = (d * 164) >> 10; // 512 to as much round as along
    s.thin[i] = div(131072, root(262144 + e * e));
  }
  s.turn[KNOTS] = s.turn[KNOTS - 1], s.thin[KNOTS] = s.thin[KNOTS - 1];
  // in the tube's own three ways: across it, along it and from it to the wall. Each is so much more for one LED across, 65536 to an LED
  const nx = (sine(FOLD[0] + 16384) * FOLD[1]) >> 14, ny = (sine(FOLD[0]) * FOLD[1]) >> 14, deep = (((D * FOLD[2]) >> 10) * (s.k[3] >> 4)) >> 12;
  const tilt = (x, y, z) => { const up = (y * cr - x * sr) >> 14; return [(x * cr + y * sr) >> 12, (up * cl + z * sl) >> 12, (z * cl - up * sl) >> 12]; }; // 65536 to one, from 16384
  const flat = tilt(16384, 0, 0), per = div(268435456, (R * R) >> 8), foot = (((D * D) >> 14) * per) >> 16;
  const { hyp, atan, low, high, fall, soft, turn, thin, hl, ht, off, tone } = s;
  for (let y = 0; y < H; y++) {
    const dx = -fx, dy = 256 * y - fy, up = (dy * cr - dx * sr) >> 14;
    let X = (dx * cr + dy * sr) >> 6, A = (up * cl + D * sl) >> 6, Z = (D * cl - up * sl) >> 6;
    let e = ny * (y - 64) - nx * 32; // which leaf of the wall this is, and how far across it, 262144 to one
    for (let x = 0; x < W; x++, X += flat[0], A += flat[1], Z += flat[2], e += nx) {
      const m = (e >> 6) & 8191, over = ((m < 4096 ? m : 8192 - m) * deep) >> 12, qa = A - ((over * sl) >> 6), qz = Z - ((over * cl) >> 6); // 256 to an LED, and out of the wall
      const px = mag(X) >> 10, pz = mag(qz) >> 10, pa = mag(qa) >> 10, big = max(px, pz, 1), k = div(min(px, pz) << 11, big), r = (big * hyp[k]) >> 14;
      let c = 0;
      const along = pa < r ? low[div(pa << 11, r)] : high[div(r << 11, max(1, pa))], w = 9216 + (qa < 0 ? -along : along);
      if (w >= 512 && w < 17920) {
        const j = w >> 10, near = clip((((r * r + pa * pa) >> 10) * per >> 16) - foot, 0, 2047), n = w >> 9, f = w & 511, g = (r * soft[near]) >> 6;
        const t = (((ht[j] - mag((w & 1023) - 512)) * g) >> 6) * 77 >> 10;
        if (t > -128) {
          let u = px <= pz ? atan[k] : 16384 - atan[k];
          if (qz < 0) u = 32768 - u;
          if (X < 0) u = -u;
          u = (u + turn[n] + (((turn[n + 1] - turn[n]) * f) >> 9) + off[j]) & 65535;
          const cell = u * CELLS, i = cell >> 16, o = ((((((hl[j * CELLS + i] - mag(((cell & 65535) >> 4) - 2048)) * g) >> 6) * thin[n]) >> 8) * 80) >> 10;
          if (o > -128) c = tone[(((((min(256, t + 128) * min(256, o + 128)) >> 8) * min(256, (ht[j] * g) >> 10)) >> 8) * fall[near]) >> 8];
        }
      }
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
