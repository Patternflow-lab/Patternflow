// ===== Patternflow pattern =====
// Title:   Dynamic Aperture
// Family:  sextupole
// Idea:    A sheet cut into square panes is struck about once a second. Each strike bends all of it in one frame. Where it is still whole it shines, and the farther it is pulled the deeper the colour, violet, then blue, then black, so nothing has an outline. Between strikes the oldest bend is slowly let go
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 789, sheet 791. A ring that stores a beam has sextupole magnets in it, whose push grows with the square of how far out a particle flies. Near the middle the beam goes round for hours, and past a certain edge the same magnets throw it out. That edge is the dynamic aperture. Michel Henon, who came to it from the orbits of stars, worked out the same map in 1969. Kept here are the last six strikes, taken back one by one from every LED to a flat sheet. From memory
// Round:   791
// ===============================
// @matrix 64x128
// @knobs Crease=0..1, Force=0..4, Ribbon=0..1, Gap=-1..1
// Buttons: K2 tap strikes in the frame it is pressed
//
// Knob 1: whether a strike bends or folds. It opens at 0, all the way to the left, where the sheet bends along a curve and the panes go soft. To the right it folds along a straight line, first on top of the curve and then instead of it, until only corners are left and the panes lie in zigzags over the whole panel
// Knob 2: how hard it is struck. It opens at 2. To the left the sheet gets flatter until it is an even net that hardly gives. To the right it is torn away from the middle, and what is left hangs in the dark
// Knob 3: how far the panes have joined up into ribbons. It opens at 0, all the way to the left, as a net. To the right the gaps that run one way get thinner and fill with light, blue, violet and pink like the rest, until they are gone and long ribbons run through every bend
// Knob 4: how much dark there is between the panes. It opens at 0.06, near the middle, a little under a third of the way from one pane to the next. To the left the gaps go down to thin wire, and to the right they grow until the panes are loose chips
//
// Everything after this line is whole numbers, and firmware does the same sums. The strikes are worked backwards. Every other LED asks where on the flat sheet it came from, and the LEDs between ask whether that is a pane or a gap.
const W = 64, H = 128, NX = 33, NY = 65, HELD = 6, FAR = 87040; // the panel, a point at every other LED, the strikes it is bent by, and 340 LEDs, 256 to one
const { max, min, imul, clz32 } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const GLOW = [[0, 0, 0], [0, 0, 96], [40, 24, 255], [176, 96, 255], [255, 232, 240]]; // from pulled apart to not at all
const TURNS = [10600, 14200, 18400, 22800, 25200]; // how far round it is from one strike to the next, 65536 to a circle

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), px: new Int32Array(NX * NY), py: new Int32Array(NX * NY), lit: new Int32Array(NX * NY), haze: new Int32Array(NX * NY), over: new Int32Array(NX),
    wave: new Int32Array(1025), ink: new Uint8Array(1025 * 3), at: new Int32Array(HELD), hit: new Int32Array(HELD),
    dice: Math.floor(Math.random() * 4294967296) >>> 0, n: 0, turn: 0, left: 0, age: 0, wait: 0, part: 0, rest: 0,
  };
  for (let i = 0; i <= 1024; i++) {
    const z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    s.wave[i] = i & 512 ? -h : h; // a sine, 16384 to one
    const u = i * 4, j = min(3, u >> 10), g = u - (j << 10);
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = GLOW[j][z] + (((GLOW[j + 1][z] - GLOW[j][z]) * g) >> 10);
  }
  s.at[0] = s.dice & 65535;
  for (let i = 0; i < HELD; i++) s.age = 700, strike(s);
  s.age = 300;
}

function strike(s) { // the longer it waited, the harder it comes. A tap soon after another is a light one
  for (let i = HELD - 1; i > 0; i--) s.hit[i] = s.hit[i - 1], s.at[i] = s.at[i - 1];
  const h = mix(s.dice, ++s.n);
  if (--s.left < 0) s.left = 5 + ((h >>> 8) & 3), s.turn = TURNS[(h >>> 12) % 5];
  s.hit[0] = clip(100 + ((s.age * 66) >> 8), 130, 380), s.at[0] = (s.at[0] + s.turn) & 65535;
  s.age = 0, s.wait = 450 + (((h & 255) * 650) >> 8); // milliseconds to the next
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.age += ms, s.rest = max(0, s.rest - ms);
  const tap = input && input.btnPressed && input.btnPressed[1] && !s.rest;
  if (tap) s.rest = 240; // pressed again sooner it does nothing, so it can not be made to flash
  if (tap || s.age >= s.wait) strike(s);
}

const doublings = (q) => { const l = 31 - clz32(q | 1); return l * 64 + (l > 6 ? (q >> (l - 6)) & 63 : (q << (6 - l)) & 63); }; // 64 to one

export function draw(display, params) {
  const s = params.st, { k, px, py, lit, haze, over, wave, ink, at, hit } = s;
  const sine = (a) => { a &= 65535; const i = a >> 6; return wave[i] + (((wave[i + 1] - wave[i]) * (a & 63)) >> 6); };
  const hard = k[1] < 512 ? 64 + ((k[1] * 24) >> 6) : 256 + (((k[1] - 512) * 56) >> 8), square = (357 * hard) >> 8, line = (2500 * (hard > 256 ? 256 + ((hard - 256) >> 2) : hard)) >> 8, soft = 256 - k[0], sharp = min(256, 3 * k[0]);
  const gone = (min(256, div(s.age * 256, s.wait)) * 160) >> 8; // the oldest strike is let go while the newest waits, five eighths of it. The rest goes when the next one comes
  const co = [], si = [], bend = [], fold = [], push = [];
  for (let i = 0; i < HELD; i++) {
    const w = (hit[i] * (i === HELD - 1 ? 256 - gone : 256)) >> 8;
    co[i] = sine(at[i] + 16384), si[i] = sine(at[i]), bend[i] = (((square * w) >> 8) * soft) >> 8, fold[i] = (((line * w) >> 8) * sharp) >> 8, push[i] = ((4992 + hard * 8) * w) >> 8;
  }
  for (let y = 0, j = 0; y < NY; y++) for (let x = 0; x < NX; x++, j++) { // where every point was before the strikes, the last one taken back first
    let X = x * 512 - 4096, Y = y * 512 - 21504, stays = 1;
    for (let i = 0; i < HELD; i++) {
      const a = (co[i] * X + si[i] * Y) >> 14, b = a >> 3; // how far out it flies, along the way the magnet pushes by
      const v = clip(((((b * b) >> 8) * bend[i]) >> 9) + ((((a < 0 ? -a : a) >> 2) * fold[i]) >> 10) - push[i], -120000, 120000);
      X += (si[i] * v) >> 14, Y -= (co[i] * v) >> 14;
      if (X > FAR || X < -FAR || Y > FAR || Y < -FAR) { X = clip(X, -FAR, FAR), Y = clip(Y, -FAR, FAR), stays = 0; break; }
    }
    px[j] = X, py[j] = Y, lit[j] = stays;
  }
  const apart = (a, b) => { const u = (px[b] - px[a]) >> 5, v = (py[b] - py[a]) >> 5; return u * u + v * v; }; // 256 when they are as far apart as at first
  over.fill(0);
  for (let y = 0, j = 0; y < NY; y++) for (let x = 0, last = 0; x < NX; x++, j++) { // how far the sheet is pulled apart there. The farther, the darker, and black at six and a half times
    const next = x < NX - 1 ? apart(j, j + 1) : 0, below = y < NY - 1 ? apart(j, j + NX) : 0;
    const q = max(0, doublings((max(last, next) + max(over[x], below)) >> 1) - 512);
    last = next, over[x] = below, haze[j] = q, lit[j] = lit[j] ? clip(1024 - ((q * 759) >> 8), 0, 1024) : 0;
  }
  const wide = 45875 - k[3] * 60, lo = (65536 - wide) >> 1, more = 2048 + k[2] * 6; // of 65536 to a pane and the gap after it
  const across = wide + (((65536 - wide) * k[2]) >> 9), on = (65536 - across) >> 1; // the gaps that run the other way get half as wide, and fill with light
  const mean = ((wide >> 8) * (across >> 8)) >> 6, rest = ((wide >> 8) * (256 - (across >> 8))) >> 6;
  const melt = 1838 - 2 * doublings(more); // from there on a pane is about as fine as the LEDs, and melts into the gap round it
  const shine = (x, y, o, n, p, g) => display.setPixel(x, y, (ink[o] * n + ink[p] * g) >> 10, (ink[o + 1] * n + ink[p + 1] * g) >> 10, (ink[o + 2] * n + ink[p + 2] * g) >> 10);
  for (let y = 0; y < NY - 1; y++) for (let x = 0; x < NX - 1; x++) { // two by two LEDs between four points
    const j = y * NX + x, m = j + NX, l0 = lit[j], l1 = lit[j + 1], l2 = lit[m], l3 = lit[m + 1];
    if (!(l0 | l1 | l2 | l3)) { for (let i = 0; i < 4; i++) display.setPixel(2 * x + (i & 1), 2 * y + (i >> 1), 0, 0, 0); continue; }
    const fine = clip((((haze[j] + haze[j + 1] + haze[m] + haze[m + 1]) >> 2) - melt) * 2, 0, 256);
    const u0 = px[j] * 8, u1 = px[j + 1] * 8, u2 = px[m] * 8, u3 = px[m + 1] * 8, v0 = (py[j] * more) >> 8, v1 = (py[j + 1] * more) >> 8, v2 = (py[m] * more) >> 8, v3 = (py[m + 1] * more) >> 8;
    for (let r = 0; r < 2; r++) {
      let n0 = 0, n1 = 0, g0 = 0, g1 = 0; // how much of two LEDs is pane, and how much is a gap that fills
      if (fine < 256) for (let q = 0; q < 2; q++) { // four looks for every LED
        const g = 4 * r + 2 * q + 1, ua = u0 * (8 - g) + u2 * g, va = v0 * (8 - g) + v2 * g, ub = u1 * (8 - g) + u3 * g - ua, vb = v1 * (8 - g) + v3 * g - va;
        for (let f = 1; f < 8; f += 2) if ((((8 * va + vb * f) >> 6) - lo & 65535) < wide) {
          if ((((8 * ua + ub * f) >> 6) - on & 65535) < across) f < 4 ? n0 += 256 : n1 += 256;
          else f < 4 ? g0 += 256 : g1 += 256;
        }
      }
      n0 += ((mean - n0) * fine) >> 8, n1 += ((mean - n1) * fine) >> 8, g0 += ((rest - g0) * fine) >> 8, g1 += ((rest - g1) * fine) >> 8;
      const g = 1 + 2 * r, la = l0 * (4 - g) + l2 * g, lb = l1 * (4 - g) + l3 * g, o = (la * 3 + lb) >> 4, p = (la + lb * 3) >> 4;
      shine(2 * x, 2 * y + r, o * 3, n0, ((o * k[2]) >> 8) * 3, g0), shine(2 * x + 1, 2 * y + r, p * 3, n1, ((p * k[2]) >> 8) * 3, g1);
    }
  }
}
