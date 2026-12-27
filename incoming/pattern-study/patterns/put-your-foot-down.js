// ===== Patternflow pattern =====
// Title:   Put Your Foot Down
// Family:  underfoot
// Idea:    You are lying under a glass floor, and somebody is dancing on it. A foot in the air is only its shadows, a blue one and a pink one, because two coloured lamps hang over the floor and each throws its own. They run together as the foot comes down, and where they meet there is a sole, pressed flat on the glass with every ridge of its tread sharp. It lands on the heel and leaves off the toe. After two or three dances they walk off over the edge, and whoever is next has started across before the last foot is gone: trainers first, then a cat, then somebody with no shoes on, then boots
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 745; two coloured lamps whose shadows part and meet were in round 733's Ring the Changes, and what is near the glass being sharp and what is far from it a blur in round 435's Frosted Pane
// Round:   745
// ===============================
// @matrix 64x128
// @knobs Toes=-1..1, Feet=0..4, Stomp=-1..1, Shoes=0..1
// Buttons: K1 tap makes them leap with a half turn, and changes the lamps
//
// Knob 1: how they stand, from pigeon-toed, through straight, to toes flung out
// Knob 2: how many feet, from one that is longer than the panel, through a pair, to four pairs
// Knob 3: how high they step, from a shuffle that hardly leaves the glass to stamping
// Knob 4: what is on the feet, from trainers, through a cat and bare feet, to boots, changed from the heel up
//
// A sole is a picture, 64 by 128, drawn once: how far each texel is from the
// outline, and whether there is rubber there. A foot on the panel is that picture turned,
// moved and scaled, and so is each of its shadows, because the shadow of a flat thing on a
// flat floor is the same thing sheared. All that changes with the height is how
// wide the edge is, so one lookup gives a sharp sole on the glass and a soft
// shadow from up in the air.
//
// The ground is what the two lamps make together. A shadow takes one of them away, and
// what is left is the other one's colour.
//
// A foot that is down stays where it is, the way walking goes. Only the other one moves.
// The first draft turned both with the body, and the treads sliding by flashed
// over half the panel. A tread that does slide goes soft.
//
// Shadows are soft, so they are worked out on every other row, and along it on every
// second or fourth LED. The soles are worked out on all of them.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 8333, TX = 64, TY = 128, OX = 32, OY = 20; // a tick is in microseconds, 120 a second; the picture of a sole, one texel to an LED at full size, and where its heel is in it
const CP = [ // the outlines of four left feet from heel to toe, 13 points each: how far up, where its middle is and half its width, both in 16ths
  0, 0, 0, 2, 0, 104, 7, 0, 170, 14, 0, 189, 24, -10, 176, 36, -26, 154, 46, -22, 170, 56, -5, 208, 64, 10, 224, 72, 19, 211, 79, 27, 173, 84, 33, 118, 88, 38, 0,
  18, 0, 0, 19, 0, 70, 22, 0, 130, 26, 0, 168, 32, 0, 200, 38, 0, 220, 45, 0, 232, 52, 0, 234, 58, 0, 226, 64, 0, 204, 69, 0, 160, 73, 0, 90, 75, 0, 0,
  0, 0, 0, 2, 0, 90, 7, -2, 148, 14, -4, 166, 24, -14, 150, 34, -30, 126, 44, -32, 130, 54, -20, 160, 62, -8, 194, 68, 0, 204, 74, 4, 184, 78, 0, 132, 81, -4, 0,
  0, 0, 0, 1, 0, 128, 4, 0, 192, 20, 0, 204, 30, -8, 180, 38, -14, 164, 48, -12, 178, 58, 0, 222, 68, 12, 240, 79, 18, 232, 86, 22, 196, 91, 24, 130, 93, 26, 0,
];
const TOES = [112, 1356, 82, 16, 1416, 54, -58, 1390, 50, -124, 1328, 46, -172, 1244, 42, 152, 1068, 102, 60, 1216, 114, -60, 1216, 114, -152, 1068, 102]; // five for the bare foot and four for the cat: across, up and how big, in 16ths
const LAMPS = [0xf01e74, 0x0064d2, 0x5014f0, 0x00b43c, 0x3c9600, 0x005a78, 0x7800c8, 0x005ae6]; // two lamps to a set, and what they make together is the ground
const SHOES = [ // the sole, the heel and the tread: a trainer, a cat, a bare foot and a boot
  0x141c78, 0xffb400, 0xfff4dc,
  0xffbe00, 0xffbe00, 0xf01e96,
  0x6e14dc, 0x6e14dc, 0xffdc96,
  0x008c5a, 0x5a1ea0, 0xffb4d2,
];
const SIZE = [448, 346, 282, 176, 122], LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const HX = 14 * 256 + 100;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (a, b) => Math.trunc(a / b);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const half = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's sine, Q14, half a turn in 2048
const sine = (a) => ((a &= 4095) < 2048 ? half(a) : -half(a - 2048));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
const ease = (t) => (((t * t) >> 12) * (12288 - 2 * t)) >> 12; // 0 to 4096 and the same back, slow at both ends
const ints = (n) => new Int32Array(n);

const gap = new Uint8Array(TX * TY * 4), tread = new Uint8Array(TX * TY * 4), SOFT = new Uint8Array(1025); // for each of the four, how far a texel is from its edge, in quarters and 128 on it, less inside; its tread; and a soft edge
function lug(style, x, y, d) { // is there rubber here. All in 16ths, x from the middle and y from the heel, d in from the edge
  const c = x < 5 ? 5 - x : x - 5, m = (v, n) => ((v % n) + n) % n, far = (a, b) => root((x - a) * (x - a) + (y - b) * (y - b));
  if (style === 2) { // skin: a whorl on the ball, another on the heel and a dab on every toe
    if (d < 22) return 0;
    if (y > 1296) return 1;
    return y > 700 ? (m(far(24, 1040) + 20, 72) < 32 ? 1 : 0) : y < 400 ? (m(far(0, 190) + 20, 72) < 32 ? 1 : 0) : 0;
  }
  if (style === 1) { // pads
    if (far(0, 790) < 118 || far(-94, 680) < 88 || far(94, 680) < 88 || far(0, 660) < 70) return 1;
    for (let k = 15; k < 27; k += 3) if (far(TOES[k], TOES[k + 1]) < TOES[k + 2] - 42) return 1;
    return 0;
  }
  if (d < 34) return 0;
  if (style === 0) {
    const r = far(8, 992);
    if (r < 146) return m(r, 58) < 30 ? 1 : 0;
    if (y > 480 && y < 700) return 0;
    const z = m(x + 640, 144) - 72;
    return m(y + (((z < 0 ? -z : z) * 230) >> 8), 84) < 42 ? 1 : 0;
  }
  if (d < 104) return m(y, 128) < 88 ? 1 : 0;
  return c < 16 ? 0 : m(y + ((c * 205) >> 8), 176) < 104 ? 1 : 0;
}
function make() {
  const mid = ints(TY), wide = ints(TY);
  for (let s = 0; s < 4; s++) {
    const o = s * 39, from = CP[o], len = CP[o + 36], T = s * TX * TY;
    for (let y = from, i = 0; y <= len; y++) {
      while (i < 11 && y > CP[o + i * 3 + 3]) i++;
      const a = o + i * 3, t = over((y - CP[a]) * 4096, CP[a + 3] - CP[a]), e = ease(t);
      mid[y] = CP[a + 1] + (((CP[a + 4] - CP[a + 1]) * e) >> 12), wide[y] = CP[a + 2] + (((CP[a + 5] - CP[a + 2]) * (i > 1 && i < 11 ? e : t)) >> 12);
    }
    for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
      const x = (i - OX) * 16, y = (j - OY) * 16, y1 = clip(j - OY, from, len);
      let best = 1 << 30;
      for (let k = y1, d = 0; d * d * 256 < best; d++, k = y1 + d) for (let e = 0; e < 2; e++, k = y1 - d) if (k >= from && k <= len) for (let q = -1; q < 2; q += 2) { const u = mid[k] + q * wide[k] - x, v = k * 16 - y, w = u * u + v * v; if (w < best) best = w; } // up and down from the nearest row, until they are all further off
      let r = root(best);
      if (y1 === j - OY && Math.abs(x - mid[y1]) <= wide[y1]) r = -r;
      if (s === 1 || s === 2) for (let k = s > 1 ? 0 : 15, to = s > 1 ? 15 : 27; k < to; k += 3) r = Math.min(r, root((x - TOES[k]) * (x - TOES[k]) + (y - TOES[k + 1]) * (y - TOES[k + 1])) - TOES[k + 2]);
      gap[T + j * TX + i] = clip(128 + (r >> 2), 0, 255);
      let n = 0;
      if (r <= 0) for (let a = 0; a < 9; a++) n += lug(s, x + ((a % 3) - 1) * 5, y + (over(a, 3) - 1) * 5, -r);
      tread[T + j * TX + i] = over(n * 255, 9);
    }
  }
  for (let i = 0; i <= 1024; i++) SOFT[i] = Math.min(255, ease(i * 4) >> 4);
}
const F = 8; // feet at most
const newState = () => ({ acc: 0, first: 1, seed: 0, count: 0, k: ints(4), want: ints(4), clock: 0, kind: 0, at: 0, last: -1, left: 2, turn: 0, veer: 0, b: 66, lamps: 0, was: 0, fade: 256, wait: 0, feet: 0, who: 0,
  x: ints(F), y: ints(F), a: ints(F), x0: ints(F), y0: ints(F), a0: ints(F), x1: ints(F), y1: ints(F), a1: ints(F), t: ints(F), n: ints(F), lift: ints(F), h0: ints(F), p0: ints(F), way: ints(F), h: ints(F), p: ints(F), v: ints(F), shoe: ints(F) });
const rnd = (s) => hash(s.seed + s.count++);
const MARCH = 0, TWIST = 1, KICK = 2, TAPS = 3, LEAP = 4, CROSS = 5, SLIP = 6, ROUND = 7, SWAP = 8, DROP = 9, BEATS = [4, 4, 4, 4, 4, 4, 4, 4, 5, 1];
const SLIDE = 0, STEP = 1, TAP = 2, JUMP = 3, FALL = 4, HANG = 5, HEADS = [0, 380, -380, 640, -640, 2048, 1700, -1700];
const many = (s) => (s.k[1] < 180 ? 1 : s.k[1] < 660 ? 2 : s.k[1] < 900 ? 4 : 8);
const home = (f) => (f ? HX : -HX);
const relamp = (s) => { s.was = s.lamps, s.lamps = (s.lamps + 1) & 3, s.fade = 0; };
const each = (s, f, does) => { for (let d = 0; d * 2 < Math.max(2, s.feet); d++) { const i = d * 2 + (s.feet < 2 ? f * 8 : f ^ (d & 1)); if (i < s.feet) does(i, d & 1 ? -1 : 1, d); } }; // every dancer's foot f, 0 the left and 1 the right. Every other dancer uses the other foot, and one that stands alone sits out the beats of the one it has not got
function go(s, f, x, y, a, lift, n, way) { // send it to a place beside the dancer, x to the right and y ahead, in n ticks. Only the foot that is sent moves: the other one stands where it was put down
  const c = sine(s.turn + 1024), e = sine(s.turn);
  each(s, f, (i, m, d) => {
    const u = s.feet < 2 ? over(x, 5) : x * m;
    s.x0[i] = s.x[i], s.y0[i] = s.y[i], s.a0[i] = s.a[i], s.x1[i] = (u * c + y * e) >> 14, s.y1[i] = (y * c - u * e) >> 14, s.a1[i] = s.turn + a * m, s.t[i] = -d * 4, s.h0[i] = s.h[i], s.p0[i] = s.p[i], s.n[i] = n, s.lift[i] = lift, s.way[i] = way;
  });
}
function put(s, f) { // stand it out of sight behind where the dancer will come from
  const c = sine(s.turn + 1024), e = sine(s.turn), y = -100 * 256;
  each(s, f, (i, m, d) => { const u = home(f) * m; s.x[i] = (u * c + y * e) >> 14, s.y[i] = (y * c - u * e) >> 14, s.a[i] = s.turn, s.shoe[i] = s.who + d; });
}
function beat(s) { // one beat of a dance
  const i = s.at, f = i & 1, L = 256, B = s.b, bend = Math.abs(s.k[0]), g = f ? 1 : -1;
  switch (s.kind) {
    case MARCH: s.turn += s.veer, go(s, f, home(f), 0, 0, 256, B - 3, STEP); break; // on the spot, turning
    case TWIST: go(s, f, home(f), 0, i < 2 ? g * 420 : 0, 0, B - 6, SLIDE); break; // toes out over the glass, one and then the other, and in again
    case KICK: go(s, f, home(f) + (i < 2 ? g * 2600 : 0), 0, i < 2 ? g * (320 - ((bend * 240) >> 8)) : 0, 220, B - 3, STEP); break; // toes out, one and then the other, and in again
    case TAPS: go(s, i >> 1, home(i >> 1), 0, 0, 0, B - 4, TAP); break;
    case LEAP: if (i === 1) { s.turn += s.veer; for (let q = 0; q < 2; q++) go(s, q, home(q), 0, 0, 290, over(B * 9, 4), JUMP); } break;
    case CROSS: go(s, f, i < 2 ? -over(home(f), 3) : home(f), i < 2 ? (f ? -20 : 18) * L : 0, i < 2 ? 200 : 0, 256, B - 3, STEP); break; // one across the other and back
    case SLIP: if (i > 1) go(s, f, home(f), 0, 0, 230, B - 3, STEP); else for (let q = 0; q < 2; q++) go(s, q, home(q), (q === f ? 14 : -14) * L, 0, 0, B - 6, SLIDE); break; // the splits, one way and the other
    case ROUND: if (!i) go(s, 1, home(1), 0, 0, 300, B * 4 - 6, HANG), go(s, 0, 0, 0, 0, 0, B - 20, SLIDE); else if (i === 1) go(s, 0, 0, 0, 4096, 0, B * 2, SLIDE); else if (i === 3) go(s, 0, home(0), 0, 4096, 0, B - 8, SLIDE); break; // round on one
    case SWAP: { // off over the edge, and before the last foot is gone somebody else is stepping on
      const reach = () => 20 - ((Math.abs(sine(s.turn)) * 6) >> 14); // the first step off stays in sight. The panel is half as wide as it is tall
      if (i < 2) go(s, f, home(f), (reach() + i * 80) * L, 0, 280, B - 2, STEP);
      else if (i === 2) {
        go(s, 0, home(0), 200 * L, 0, 280, B - 2, STEP);
        s.turn = HEADS[rnd(s) & 7], s.who++, relamp(s), put(s, 1), go(s, 1, home(1), -reach() * L, 0, 200, B - 22, STEP);
      } else { if (i === 3) put(s, 0); go(s, i & 1 ^ 1, home(i & 1 ^ 1), 0, 0, 280, B - 2, STEP); }
      break;
    }
  }
}
function pick(s) { // what comes next: two dances, or three, and then they walk off
  const was = s.kind, r = rnd(s);
  for (let i = 0; i < F; i++) if (s.a[i] - s.turn > 2048) s.a[i] -= 4096;
  let k = was;
  if (s.left-- <= 0) k = s.feet > 2 ? LEAP : SWAP, s.left = 2 + (r & 1);
  else if (was === DROP) k = MARCH;
  else while (k === was || k === s.last || (was === SWAP && k > 3 && k !== CROSS)) k = rnd(s) & 7;
  s.last = was, s.kind = k, s.at = 0; {
    let d = HEADS[(r >> 2) & 7] - s.turn & 4095; // where they face next: mostly up the panel or down it, or across a corner
    if (d > 2048) d -= 4096;
    s.veer = k === LEAP ? (r & 2 ? 2048 : -2048) : d >> 2;
  }
}
function enter(s) { // they come down out of nowhere, the left foot first
  s.feet = many(s), s.kind = DROP, s.at = 0, s.clock = 0, s.left = 2, s.turn = 0;
  for (let f = 0; f < 2; f++) put(s, f), each(s, f, (i, m) => { s.x[i] = s.feet < 2 ? over(home(f), 5) : home(f) * m, s.y[i] = 0, s.h[i] = 1500, s.p[i] = 0; });
  go(s, 0, home(0), 0, 0, 170, 40, FALL), go(s, 1, home(1), 0, 0, 560, 72, FALL);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (many(s) !== s.feet) enter(s);
  if (++s.clock >= s.b) {
    s.clock = 0, s.b = 66 + (s.kind === SWAP ? 6 : 0) + (s.k[2] > 0 ? (s.k[2] * 26) >> 8 : 0) + (s.feet < 2 ? 14 : s.feet > 2 ? 12 : 0); // a high step takes longer, and so does a big foot
    if (++s.at >= BEATS[s.kind]) pick(s);
    beat(s);
  }
  if (s.wait < 999) s.wait++;
  if (s.fade < 256) s.fade += 8;
  const high = s.k[2] < 0 ? 256 + ((s.k[2] * 236) >> 8) : 256 + ((s.k[2] * 330) >> 8);
  for (let i = 0; i < s.feet; i++) {
    const px = s.x[i], py = s.y[i], pa = s.a[i];
    if (s.t[i] < s.n[i]) {
      const t = ++s.t[i], n = s.n[i], way = s.way[i];
      if (t > 0) {
        const u = over(t * 4096, n), w = 4096 - u, e = way === SLIDE ? ease(u) : way === HANG ? 0 : ease(clip(((u - 600) * 5) >> 2, 0, 4096));
        let X = s.x0[i], Y = s.y0[i], A = s.a0[i];
        s.a[i] = A + (((s.a1[i] - A) * e) >> 12);
        if (way === JUMP) { // round the middle, not across it
          const hx = (i & 1 ? 1 : -1) * (s.feet < 2 ? over(HX, 5) : HX), at = (a, x, y) => { X = x + ((hx * sine(a + 1024)) >> 14), Y = y - ((hx * sine(a)) >> 14); };
          at(A, 0, 0);
          const rx = s.x0[i] - X, ry = s.y0[i] - Y;
          at(s.a[i], (rx * (4096 - e)) >> 12, (ry * (4096 - e)) >> 12);
          s.x[i] = X, s.y[i] = Y;
        } else s.x[i] = X + (((s.x1[i] - X) * e) >> 12), s.y[i] = Y + (((s.y1[i] - Y) * e) >> 12);
        if (way === SLIDE) s.h[i] = s.p[i] = 0;
        else if (way === TAP) s.h[i] = 0, s.p[i] = (((sine(u >> 1) * 120) >> 14) * Math.min(high, 340)) >> 8;
        else {
          const m = way === FALL ? 0 : way === HANG ? 700 : 2048, up = u < m, q = up ? 4096 - over(u * 4096, m) : over((u - m) * 4096, 4096 - m);
          const fall = 4096 - clip(w * 5, 0, 4096), z = way === HANG && !up ? 4096 - ((fall * fall) >> 12) : 4096 - ((q * q) >> 12);
          s.h[i] = (((s.lift[i] * z) >> 12) * (way === JUMP ? Math.max(high, 150) : high)) >> 8; // a leap is a leap
          s.p[i] = way === STEP ? (((up ? -170 : 170) * sine(q >> 1)) >> 14) * high >> 8 : 0; // off the toe and on to the heel
        }
        const q0 = 4096 - clip(u * 3, 0, 4096); // sent off before it was down, it comes on from where it is
        s.h[i] = Math.max(s.h[i], (s.h0[i] * q0) >> 12), s.p[i] += (s.p0[i] * q0) >> 12;
        if (t === n) { s.h[i] = s.p[i] = 0; if (way === JUMP && !i) relamp(s); }
      }
    }
    const v = Math.max(Math.abs(s.x[i] - px), Math.abs(s.y[i] - py)) + Math.abs(s.a[i] - pa) * 15; // how fast it goes over the glass, 16ths of a 256th of an LED a tick
    s.v[i] += (v * 16 - s.v[i]) >> 3;
  }
}
export function setup(params) { make(); params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, enter(s);
  if (input && input.btnPressed && input.btnPressed[0] && s.wait > 200) { s.wait = 0, s.last = s.kind, s.kind = LEAP, s.at = 1, s.clock = 0, s.left = Math.max(1, s.left), s.veer = rnd(s) & 1 ? 2048 : -2048; beat(s); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const near = [ints(W), ints(W)], far = [ints(W), ints(W)], row = new Uint32Array(W), REC = ints(256), WEAR = ints(256); // what is left of either lamp along a row; the row itself; and how soft and how strong a shadow is by the height
const still = ints(F), a11 = ints(F * 3), a12 = ints(F * 3), a21 = ints(F * 3), a22 = ints(F * 3), cx = ints(F * 3), cy = ints(F * 3), room = ints(F * 3), y0 = ints(F * 3), y1 = ints(F * 3), ACROSS = ints(W), OUTER = ints(256), INNER = ints(256); // where a picture lies on the panel, how much of it is in use, and on which rows
let x0 = 0, x1 = 0;
const U0 = [ints(F * 3), ints(F * 3)], DX = [a11, a21], DY = [a12, a22], LO = [ints(F * 3), ints(F * 3)], UP = [ints(F * 3), ints(F * 3)], IN = [new Float64Array(F * 3), new Float64Array(F * 3)], OUT = [new Float64Array(F * 3), new Float64Array(F * 3)], LEAN = [new Float64Array(F * 3), new Float64Array(F * 3)];
function edges(j, k, u, lo, up) { // across the picture, k 0, or along it: which LEDs of a row are between lo and up. Both ends move by the same step from row to row, 65536ths of an LED
  const du = DX[k][j], one = over((lo - u) * 65536, du || 1), two = over((up - u) * 65536, du || 1);
  U0[k][j] = u, LO[k][j] = lo, UP[k][j] = up, IN[k][j] = Math.min(one, two), OUT[k][j] = Math.max(one, two), LEAN[k][j] = over(-DY[k][j] * 65536, du || 1);
}
function begin(j, y) {
  x0 = 0, x1 = W - 1;
  for (let k = 0; k < 2; k++) {
    const du = DX[k][j];
    if (du > -64 && du < 64) { const u = U0[k][j] + DY[k][j] * y + du * 32; if (u < LO[k][j] || u >= UP[k][j]) x1 = -1; } // it runs along the row
    else x0 = Math.max(x0, Math.ceil((IN[k][j] + LEAN[k][j] * y) / 65536)), x1 = Math.min(x1, Math.floor((OUT[k][j] + LEAN[k][j] * y) / 65536));
  }
}
export function draw(display, params) {
  const s = params.st, k1 = s.k[0], bend = Math.abs(k1), kk = s.k[1], ki = Math.min(3, kk >> 8);
  const size = ((SIZE[ki] + (((SIZE[ki + 1] - SIZE[ki]) * (kk - ki * 256)) >> 8)) * (256 - ((bend * 44) >> 8))) >> 8; // 256ths of an LED to a texel
  const toes = (k1 * 290) >> 8, n = s.feet, aa = over(180 * 256, size); // half an LED's worth of edge, in 256ths of a texel
  const A = blend(LAMPS[s.was * 2], LAMPS[s.lamps * 2], s.fade), B = blend(LAMPS[s.was * 2 + 1], LAMPS[s.lamps * 2 + 1], s.fade);
  const apart = (c) => (c & 0xff0000) | ((c >> 8) & 255), A2 = apart(A), B2 = apart(B);
  const kt = s.k[3] <= 15 ? 0 : ((s.k[3] - 15) * 51) >> 4, set = Math.min(3, kt >> 8), cut = set > 2 ? 0 : ((kt & 255) * 104) >> 8; // the next pair comes on from the heel up
  for (let i = 0; i < n; i++) {
    const d = i >> 1;
    still[i] = 256 - clip(((s.v[i] >> 4) - 16) * 3, 0, 226); // a tread that goes by is a blur
    const face = n > 2 && !(d & 1) ? 2048 : 0, m = i & 1 ? 1 : -1, cb = face ? -16384 : 16384, c = sine(s.a[i] + 1024), e = sine(s.a[i]);
    const wide = n > 1 ? m * ((Math.abs(sine(toes)) * 26) >> 6) : 0; // toes in or out need room
    const px = s.x[i] + ((wide * c) >> 14), py = s.y[i] - ((wide * e) >> 14), ang = s.a[i] + m * toes + face, ca = sine(ang + 1024), sa = sine(ang);
    const mx = n > 4 ? (d < 2 ? 16 : 48) : 32, my = n > 2 ? (d & 1 ? 96 : 32) : 64;
    const X = mx * 256 + (((px * cb) >> 14) * size >> 8), Y = my * 256 + ((-(py * cb) >> 14) * size >> 8);
    const ux = (-m * ca * size) >> 10, uy = (-m * sa * size) >> 10, vx = (sa * size) >> 10, vy = (-ca * size) >> 10; // LEDs to a texel, Q12
    const p = s.p[i], pivot = p > 0 ? OY + 10 : OY + 66; // it turns on its heel or on its toe
    for (let q = 0; q < 3; q++) { // the sole, and the shadow each lamp throws of it. A leaning sole's shadow is only sheared, so all three are straight lines through the same picture
      const j = i * 3 + q, ox = q ? (q > 1 ? 17 : -17) * size : 0, oy = q ? 8 * size : 0; // LEDs a height of one moves the shadow, 256ths
      const grow = q ? 256 + (Math.min(1400, s.h[i]) * 40 >> 8) : 256;
      const fux = ux * grow >> 8, fuy = uy * grow >> 8, fvx = (vx * grow >> 8) + (ox * p >> 10), fvy = (vy * grow >> 8) + (oy * p >> 10);
      const det = (fux * fvy >> 12) - (fvx * fuy >> 12), base = s.h[i] - (p * pivot >> 6);
      const c0 = X + (ox * base >> 8), c1 = Y + (oy * base >> 8);
      a11[j] = over(fvy * 4096, det), a12[j] = over(-fvx * 4096, det), a21[j] = over(-fuy * 4096, det), a22[j] = over(fux * 4096, det);
      // texel (OX, OY + 44) sits at the middle of the foot, and the shear counts from texel row 0
      cx[j] = c0 + (q ? (ox * p >> 10) * (OY + 44) >> 4 : 0), cy[j] = c1 + (q ? (oy * p >> 10) * (OY + 44) >> 4 : 0);
      room[j] = Math.min(13, 1 + ((aa + Math.min(q ? 54 : 16, (s.h[i] + Math.abs(p)) >> 3) * 56) >> 8)) * 4096; // how far past its outline there is anything to see
      const mid = cy[j] + (fvy * 40 >> 8), half = ((Math.abs(fuy) >> 4) * (16 + (room[j] >> 12)) + (Math.abs(fvy) >> 4) * (48 + (room[j] >> 12))); // the box of it that is in use is 16 texels either way of the middle and 48 either way of row 66.5
      y0[j] = (mid - half >> 8) - 1, y1[j] = (q ? s.h[i] || p : base <= 130 || s.h[i] <= 130) ? (mid + half >> 8) + 1 : -1;
      const ex = 128 - cx[j], ey = 128 - cy[j], far = room[j];
      edges(j, 0, ((a11[j] * ex + a12[j] * ey) >> 8) + OX * 4096, 16 * 4096 - far, 48 * 4096 + far), edges(j, 1, ((a21[j] * ex + a22[j] * ey) >> 8) + (OY + 44) * 4096, 19 * 4096 - far, 113 * 4096 + far);
    }
  }
  for (let x = 0; x < W; x++) ACROSS[x] = (x - 4) * (x - 4) * 2;
  for (let i = 0; i < 256; i++) REC[i] = over(1 << 22, aa + Math.min(i, 54) * 56), WEAR[i] = 256 - Math.min(160, i * 2), OUTER[i] = 136 + (aa + Math.min(i, 54) * 56 >> 6), INNER[i] = 120 - (aa + Math.min(i, 54) * 56 >> 6); // by the 32nd of a full height
  const order = [0, 1, 2, 3, 4, 5, 6, 7].slice(0, n).sort((a, b) => s.h[b] + Math.abs(s.p[b]) - s.h[a] - Math.abs(s.p[a]) || a - b);
  let U = 0, V = 0;
  const look = (T, o) => { const p = o * TX * TY + (V >> 12) * TX + (U >> 12), fu = (U >> 4) & 255, fv = (V >> 4) & 255; return ((T[p] * (256 - fu) + T[p + 1] * fu) * (256 - fv) + (T[p + TX] * (256 - fu) + T[p + TX + 1] * fu) * fv) >> 8; }; // 256ths
  const shade = (y, near, far) => { // what every shadow leaves of the two lamps along a row
    const da = (y - 26) * (y - 26), db = (y - 50) * (y - 50);
    for (let x = 0; x < W; x++) near[x] = 256 - ((da + ACROSS[x]) >> 7), far[x] = 256 - ((db + ACROSS[W - 1 - x]) >> 7);
    for (let i = 0; i < n; i++) for (let q = 1; q < 3; q++) {
      const j = i * 3 + q, on = q > 1 ? far : near, p = s.p[i], heel = p > 0 ? OY + 10 : OY + 66;
      if (y < y0[j] || y > y1[j]) continue;
      begin(j, y);
      if (x0 > x1) continue;
      U = U0[0][j] + a12[j] * y + a11[j] * x0, V = U0[1][j] + a22[j] * y + a21[j] * x0;
      const left = () => { // how much of the lamp gets by
        const v = V >> 12, z = Math.min(255, Math.max(0, s.h[i] + ((v - heel) * p >> 6)) >> 3), st = (v - OY < cut ? set + 1 : set) + s.shoe[i] & 3, close = gap[st * TX * TY + v * TX + (U >> 12)];
        if (close > OUTER[z]) return 256; // the nearest texel is enough to tell that all of the light gets by, or as little as can
        if (close < INNER[z]) return 256 - (255 * WEAR[z] >> 8);
        const g = look(gap, st) - 32768;
        return 256 - (SOFT[clip(512 - (g * REC[z] >> 15), 0, 1024)] * WEAR[z] >> 8);
      };
      let was = left();
      on[x0] = on[x0] * was >> 8;
      const by = (180 * 256 + 56 * Math.min(54, s.h[i] - Math.abs(p) >> 3) * size) >> 16 < 4 ? 2 : 4; // every other LED, or every fourth where the edge is wide, and in between by how far it has got
      let x = x0 + by;
      for (; x <= x1; x += by) {
        U += a11[j] * by, V += a21[j] * by;
        const now = left();
        if (by > 2) on[x - 3] = on[x - 3] * (was * 3 + now >> 2) >> 8, on[x - 2] = on[x - 2] * (was + now >> 1) >> 8, on[x - 1] = on[x - 1] * (was + now * 3 >> 2) >> 8;
        else on[x - 1] = on[x - 1] * (was + now >> 1) >> 8;
        on[x] = on[x] * now >> 8, was = now;
      }
      for (x -= by - 1; x <= x1; x++) U += a11[j], V += a21[j], on[x] = on[x] * left() >> 8;
    }
  };
  shade(0, near[0], far[0]);
  for (let y = 0; y < H; y++) {
    if (y & 1) shade(y + 1, near[1], far[1]); // every other row is halfway between the two beside it
    else if (y) near.reverse(), far.reverse();
    const [n0, n1] = near, [f0, f1] = far;
    for (let x = 0; x < W; x++) {
      const a = y & 1 ? n0[x] + n1[x] >> 1 : n0[x], b = y & 1 ? f0[x] + f1[x] >> 1 : f0[x];
      const both = A2 * a + B2 * b; // red and green at once: no two lamps come to more than 245 of either
      row[x] = 0xa0400 + ((both >>> 8) & 0xff0000) + (both & 0xff00) + Math.min(255, 40 + (((A & 255) * a + (B & 255) * b) >> 8));
    }
    for (const i of order) {
      const j = i * 3, p = s.p[i], heel = p > 0 ? OY + 10 : OY + 66;
      if (y < y0[j] || y > y1[j]) continue;
      begin(j, y);
      U = U0[0][j] + a12[j] * y + a11[j] * x0, V = U0[1][j] + a22[j] * y + a21[j] * x0;
      for (let x = x0; x <= x1; x++, U += a11[j], V += a21[j]) {
        const v = V >> 12, z = Math.max(0, s.h[i] + ((v - heel) * p >> 6));
        if (z > 134) continue;
        const st = (v - OY < cut ? set + 1 : set) + s.shoe[i] & 3, close = z < 16 ? gap[st * TX * TY + v * TX + (U >> 12)] : 128;
        if (close > 141) continue; // well off it, and there is no edge to work out; nor well inside
        const g = close < 115 ? -8192 : look(gap, st) - 32768, e = clip(512 - (g * REC[z >> 3] >> 15), 0, 1024);
        if (!e) continue;
        const c = ((256 - Math.min(256, z * 3)) * (st === 1 ? 130 + (still[i] * 126 >> 8) : still[i])) >> 8, t = look(tread, st) >> 8, w = (24 * (256 - c) + t * c) >> 8;
        const rim = clip(256 + (g >> 3), 0, 256) * 5 >> 3, q = st * 3;
        const base = v < OY + 30 ? SHOES[q + 1] : SHOES[q], much = (256 - rim) * (256 - w) >> 8, top = SHOES[q + 2];
        const col = ((((base & 0xff00ff) * much + (top & 0xff00ff) * w) >>> 8) & 0xff00ff) | ((((base & 0xff00) * much + (top & 0xff00) * w) >>> 8) & 0xff00), on = SOFT[e] * Math.min(256, 300 - z * 2) >> 8;
        row[x] = on > 254 ? col : blend(row[x], col, on);
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, row[x] >> 16, (row[x] >> 8) & 255, row[x] & 255);
  }
}
