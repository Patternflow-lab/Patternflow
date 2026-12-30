// ===== Patternflow pattern =====
// Title:   Axial Channel
// Family:  channel
// Idea:    Posts stand in rows without end, one wall of them behind another, and the only light is far behind them all. Straight ahead they are in the way of one another. Along every line they stand in there is a gap with nothing in it as far as the eye can go, so light comes down it, and where many such lines meet it comes down like a star. The posts themselves are black. They come nearer all the time, small and blue first and then as black slabs, and the eye goes between them for four walls or six. Then one stands right ahead. When it holds two fifths of the panel the way turns, and the rows open somewhere else
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 788, sheet 790. A fast ion shot into a crystal goes many times deeper when it happens to fly along a row of atoms, and Jens Lindhard worked out why (1965). Kept here are the rows and what can be seen down them. From memory
// Round:   790
// ===============================
// @matrix 64x128
// @knobs Posts=-1..1, Light=0..4, Join=0..1, Bend=0.06..1
// Buttons: K4 tap turns to the next way through in the frame it is pressed
//
// Knob 1: how thick the posts are. It opens in the middle, at 0, where they leave three fifths of the way free. To the left they shrink to a sixth and the light gets in nearly everywhere, until lines of dark points run out of every star. To the right they grow to two thirds, and what is left is slits between wide slabs
// Knob 2: where the light stands. It opens at 2, a little way behind the last wall. To the left it comes in among the posts, wall by wall, until it stands between the second and the third. There the posts are lit and the open lines are black, the same picture inside out. To the right it goes far back, and only the lines that are open all the way burn, thin on black
// Knob 3: how far the posts are drawn out along one of their two ways. All the way to the left, where it opens, they are as long as they are wide. To the right they get longer and thinner until they join end to end, and what stands in the way is bars, all lying one way, with long blades of light between them
// Knob 4: how far the straight lines are bent. It opens at 0.06, all the way to the left, where they are straight. To the right they bow, and a point where nothing is straight any more comes in from the longer side of the panel. All the way to the right it stands beside the way itself. There a wide window has opened, and every line goes round it in an arc
//
// Everything after this line is whole numbers, and firmware does the same sums. No light is drawn anywhere. For each quarter of an LED along the two ways the posts stand in, sixteen bits say which walls have a post there. Both together, and the lowest bit that is left is the first wall in the way.
const W = 64, H = 128, DEEP = 16, SPAN = 1536, MID = 768; // the panel, the walls, and room for a line across it at any slant, bent or not
const { min, max, imul, clz32 } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, 0, 15], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const GLOW = [[0, 0, 0], [0, 16, 60], [0, 58, 150], [255, 96, 110], [255, 176, 136], [255, 240, 212]]; // from no light to all of it
const FACE = [[14849, 6924, -12911, 10087], [15396, -5604, 10963, 12176], [8192, 14189, -10087, 12911], [16026, 3406, 5063, 15582], [-6138, 15191, -15826, 4240], [12911, 10087, -2845, 16135], [13421, -9397, 15191, 6138], [3406, 16026, -13583, 9162]]; // the two ways the posts stand in, 16384 to one, never level and never square to each other
const LEGS = [[5, 2, 1], [4, 1, 2], [5, 1, 3], [6, 2, 3], [4, 2, 3], [5, 3, 1], [4, 2, 1], [6, 1, 3]]; // from one post to another: how many walls deep, how many posts over each way. None of them runs into a post before the last
const LEAN = [[66, 247], [-66, 247], [128, 222], [-128, 222]]; // which way the point lies that the lines bend round, 256 to one

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), mu: new Int32Array(SPAN), mv: new Int32Array(SPAN),
    fall: new Int32Array(1024), far: new Int32Array(DEEP + 1), glow: new Int32Array(1024), ink: new Uint8Array(1025 * 3),
    dice: Math.floor(Math.random() * 4294967296) >>> 0, leg: 0, face: 0, lean: 0, p: 58982, part: 0, rest: 0, still: 0, gone: 0,
  };
  for (let i = 0, e = 65535; i < 1024; i++) s.fall[i] = 65535 - e, e = (e * 64520) >>> 16; // the light there is, 64 steps to where two thirds of it are
  for (let i = 0; i <= 1024; i++) {
    const u = i * 5, j = min(4, u >> 10), g = u - (j << 10);
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = GLOW[j][z] + (((GLOW[j + 1][z] - GLOW[j][z]) * g) >> 10);
  }
  turn(s);
}

function turn(s) { // another way through: how the rows lie, where it leads and past how many posts
  const h = mix(s.dice, ++s.leg), leg = LEGS[h & 7];
  s.n = leg[0], s.dx = h & 256 ? leg[1] : -leg[1], s.dy = h & 512 ? leg[2] : -leg[2];
  s.face = (s.face + 1 + ((h >>> 12) % 7)) & 7;
  s.gone = 0, s.lean = h >>> 30, s.ax = 56 + ((((h >>> 16) & 31) * 144) >> 5), s.ay = 112 + ((((h >>> 21) & 31) * 288) >> 5); // quarters of an LED
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (v !== s.k[i]) s.k[i] = v, s.still = 0;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.p += ms * 60, s.rest = max(0, s.rest - ms), s.still = min(1000, s.still + ms); // a little under a wall a second, 65536 to a wall. And how long the knobs have been left alone
  const tap = input && input.btnPressed && input.btnPressed[3] && !s.rest;
  if (tap) s.rest = 170; // pressed again sooner it does nothing, so it can not be made to flash
  const leg = s.n << 16, left = leg - s.p % leg; // as far as the post ahead, which is 56 LEDs wide at 27360 where the first knob opens
  if (tap || (left < 27360 && (s.still > 400 || s.p > 2 * leg))) s.p = 6554, turn(s); // while a hand is on a knob it goes on straight through, three times as far at most, so that nothing but the hand changes the picture
}

function look(s, m, step, width, lo, hi) { // which walls have a post there, for every quarter of an LED from lo to hi
  const base = s.p >> 16, into = (s.p & 65535) >> 4, open = width * 4194304;
  for (let i = lo; i <= hi; i++) m[i] = 0;
  for (let k = 0; k < DEEP; k++) {
    const grow = imul(((k + 1) << 12) - into, 4369), bit = 1 << k; // the farther the wall, the more of it goes by in a quarter of an LED
    let p = (imul(step, base + k + 1) + imul(width, 2097152) + imul(lo - MID, grow)) | 0; // where in its row, all 32 bits from one post to the next. Straight ahead that never changes
    for (let i = lo; i <= hi; i++, p = (p + grow) | 0) if ((p >>> 0) < open) m[i] |= bit;
  }
}

export function draw(display, params) {
  const s = params.st, { k, mu, mv, fall, far, glow, ink, ax, ay } = s, [cu, su, cv, sv] = FACE[s.face], slim = max(0, -k[0]);
  const thick = 380 + ((k[0] * (k[0] < 0 ? 200 : 270)) >> 8), high = thick + (((1024 - thick) * k[2]) >> 8), wide = max(150 + ((k[2] * 60) >> 8), thick - ((thick * k[2] * 90) >> 16)); // of a post, 1024 to the next one. Drawn out one way it gets thinner the other, but never so thin that there is nothing left but flicker
  // The way the panel is bent is z less z squared, with z from where the way leads. The more of the one is taken away and the more of the other put in, the nearer the point comes where it stands still, 11 LEDs away at the most. It keeps every angle. Thin posts are bent less, or they would flicker as they are swept along
  const lean = (div((k[3] - 15) * 256, 241) * (256 - ((slim * 60) >> 8))) >> 8, bend = (lean * 160) >> 8, flat = 256 - ((lean * 200) >> 8), qx = (bend * LEAN[s.lean][0]) >> 8, qy = ((ay < 256 ? -bend : bend) * LEAN[s.lean][1]) >> 8;
  const ca = (cu * flat) >> 8, sa = (su * flat) >> 8, cb = (cv * flat) >> 8, sb = (sv * flat) >> 8;
  const pu = (qx * cu + qy * su) >> 10, qu = (qx * su - qy * cu) >> 10, pv = (qx * cv + qy * sv) >> 10, qv = (qx * sv - qy * cv) >> 10; // how far along the two ways the posts stand in that is, 2 to the 20 to a quarter of an LED
  const along = (a, b, c, d, p, q) => ((a * c + b * d) * 64 - imul(a * a - b * b, p) - imul(2 * a * b, q)) | 0;
  let u0 = SPAN, u1 = -SPAN, v0 = SPAN, v1 = -SPAN; // it goes farthest somewhere on the rim of the panel
  const rim = (X, Y) => {
    const u = along(X - ax, Y - ay, ca, sa, pu, qu) >> 20, v = along(X - ax, Y - ay, cb, sb, pv, qv) >> 20;
    u0 = min(u0, u), u1 = max(u1, u), v0 = min(v0, v), v1 = max(v1, v);
  };
  for (let i = 0; i <= 256; i += 4) rim(i, 0), rim(i, 512);
  for (let i = 0; i <= 512; i += 4) rim(0, i), rim(256, i);
  look(s, mu, imul(div(s.dx * 65536, s.n), 65536), wide, max(0, u0 + MID - 4), min(SPAN - 1, u1 + MID + 4));
  look(s, mv, imul(div(s.dy * 65536, s.n), 65536), high, max(0, v0 + MID - 4), min(SPAN - 1, v1 + MID + 4));
  const base = (s.p >> 16) + 1, ahead = (base << 16) - s.p; // the wall at the eye, and how far it is
  let over = 0;
  for (let y = 16; y < 512; y += 32) for (let x = 16; x < 256; x += 32) over += mu[(along(x - ax, y - ay, ca, sa, pu, qu) >> 20) + MID] & mv[(along(x - ax, y - ay, cb, sb, pv, qv) >> 20) + MID] & 1;
  if (over > 60 || (base % s.n === 0 && ahead < 27360)) s.gone = base; // it is already behind the eye when it would cover half of the panel, or when it is the one right ahead and nobody let the way turn. Once behind, it stays there
  const past = s.gone === base ? -2 : -1;
  const gap = 1024 - ((wide * high) >> 10), open = (((gap * gap) >> 10) * gap) >> 10; // how much of three walls in a row is open. The less, the nearer the light comes
  const lets = min(open, (((open * open) >> 10) * 1599) >> 10), reach = 300 + ((((k[1] * k[1] * 1654) >> 18) * lets) >> 10); // how far to two thirds of the light
  const lit = 660 + div(((k[1] * k[1]) >> 9) * k[1], 51); // how far to where it stands, 256 to a wall
  const thin = (max(0, k[1] - 512) * min(1024, (open * 1599) >> 10)) >> 9, near = max(0, 512 - k[1]), spread = 3200 + ((near * near) >> 9) * 18; // and the nearer it stands, the wider it lights
  const into = (s.p & 65535) >> 8, all = fall[min(1023, div(min(lit, (DEEP + 1) << 8) * 64, reach))] >> 2;
  for (let i = 0; i <= DEEP; i++) { // the light on each wall, 1024 to all of it
    const z = ((i + 1) << 8) - into, q = z > lit ? div(lit * 1024, z) : 1024;
    far[i] = min(1024, div((fall[min(1023, div(z * 64, reach))] >> 2) * ((q * q) >> 10), all));
  }
  for (let i = 3; i < DEEP; i++) far[i] += ((far[DEEP] - far[i]) * min(1024, (slim * (i - 2)) >> 1)) >> 10; // thin posts far off are smaller than an LED, and what is smaller than an LED goes over into the light behind it
  for (let i = 0; i < 1024; i++) glow[i] = div(spread * 1024, spread + i * 16); // brightest where the way leads
  for (let y = 0; y < H; y++) {
    const a = 2 - ax, b = 4 * y + 2 - ay;
    let u = (along(a, b, ca, sa, pu, qu) + (MID << 20)) | 0, v = (along(a, b, cb, sb, pv, qv) + (MID << 20)) | 0;
    let ux = ca * 64 - 2 * (a * pu + b * qu), uy = sa * 64 + 2 * (b * pu - a * qu), vx = cb * 64 - 2 * (a * pv + b * qv), vy = sb * 64 + 2 * (b * pv - a * qv); // how fast both grow to the right and down
    for (let x = 0; x < W; x++) {
      let c = 0;
      for (let q = 0; q < 4; q++) { // four looks for every LED
        const e = q & 1 ? 1 : -1, f = q & 2 ? 1 : -1, m = mu[(u + e * ux + f * uy) >> 20] & mv[(v + e * vx + f * vy) >> 20] & past;
        c += far[m ? 31 - clz32(m & -m) : DEEP];
      }
      c >>= 2, c = (c * (1024 - thin) + ((c * c) >> 10) * thin) >> 10;
      const r = 4 * x + a, o = min(1024, (c * glow[(r * r + b * b) >> 8]) >> 10) * 3;
      display.setPixel(x, y, ink[o], ink[o + 1], ink[o + 2]);
      u = (u + 4 * ux - 16 * pu) | 0, v = (v + 4 * vx - 16 * pv) | 0;
      ux -= 8 * pu, uy -= 8 * qu, vx -= 8 * pv, vy -= 8 * qv;
    }
  }
}
