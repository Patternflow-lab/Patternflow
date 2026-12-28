// ===== Patternflow pattern =====
// Title:   Zone Axis
// Family:  zoneaxis
// Idea:    A crystal bigger than the panel, two kinds of atom taking turns along every edge, each atom one point of light. Two lamps wander through it, and each kind answers to only one of them. It turns, and wherever it comes round to a direction its rows run in, the atoms fall in behind one another and a row is as bright as it is deep
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 753; the rock salt lattice (W. H. and W. L. Bragg, 1913, from memory) looked at down its zone axes, the directions its planes share, an LED as bright as the atoms that stand behind it
// Round:   753
// ===============================
// @matrix 64x128
// @knobs Lens=-1..1, Layers=0..4, Twist=-1..1, Light=0..1
// Buttons: K1 tap winds the crystal up round the line of sight, one way and then the other, and it unwinds back into straight rows
//
// Knob 1: how near the crystal is, from so far that the rows stand end on and level to so near that they fly out of one point
// Knob 2: how many layers of it there are, from nine to twenty nine. The fewer they are the nearer they stand, so a row is broken up and still points somewhere
// Knob 3: how far each layer is turned past the one in front, one way or the other. In the middle it only leans by itself, and at both ends it is a whirl
// Knob 4: the light of the two atoms. Bone and red, lime and violet, gold and ultramarine, ember and azure, teal and magenta
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, GAP = 9, LEG = 10200, REST = 4200; // LEDs from atom to atom, ms from one direction to the next, and how much of that it rests
const LIGHT = [ // two atoms, one after the other. Each from the first glow up to where the most of them stand
  44, 38, 34, 150, 128, 112, 236, 220, 200, 255, 255, 250, 70, 0, 6, 224, 14, 24, 255, 100, 70, 255, 236, 215,
  30, 46, 0, 120, 190, 0, 215, 250, 70, 252, 255, 230, 34, 0, 90, 110, 20, 240, 190, 130, 255, 252, 245, 255,
  70, 28, 0, 220, 110, 0, 255, 205, 70, 255, 252, 230, 20, 4, 90, 60, 40, 240, 140, 150, 255, 250, 250, 255,
  70, 8, 30, 230, 50, 20, 255, 170, 60, 255, 250, 225, 0, 22, 90, 0, 90, 230, 60, 190, 255, 235, 255, 255,
  0, 40, 44, 0, 150, 140, 90, 240, 210, 240, 255, 250, 80, 0, 50, 220, 10, 120, 255, 120, 180, 255, 240, 246,
];
const WAY = [ // the directions it stops at, along an edge or straight across a face, round and round or back again. They are the ones the atoms stand closest behind one another in, and two it goes between share a face, so on the way over the planes stay edge on. Down an edge the atoms take turns, across a face every row is one kind
  0, 0, 16384, 0, 11585, 11585, 0, 16384, 0, 11585, 11585, 0, 16384, 0, 0, 11585, 0, 11585,
];
const DIM = [422, 318, 262, 226, 201]; // the more layers, the less light in an atom
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (v) => { let r = 0; for (let b = 1 << 30; b; b >>>= 2) { if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; } return r; };
const ease = (v) => (((v * v) >> 14) * (49152 - 2 * v)) >> 14; // 16384 is one
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
const unit = (v) => { const l = root(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; for (let i = 0; i < 3; i++) v[i] = div(v[i] * 16384, l); return v; };
const cross = (a, b) => [(a[1] * b[2] - a[2] * b[1]) >> 14, (a[2] * b[0] - a[0] * b[2]) >> 14, (a[0] * b[1] - a[1] * b[0]) >> 14];
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, gone: 33, at: 6900, k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), hi: [new Uint8Array(N), new Uint8Array(N)], lo: new Uint8Array(N), tint: [ints(256), ints(256)], near: [ints(130), ints(130)], fall: ints(320), from: 0, to: 0, hush: 9999, a: 0, b: 0, lean: 1, face: 0 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 320; i++) { const q = div(307200, 1200 + i * 64); s.fall[i] = Math.max(0, ((((q * q) >> 8) * 600) >> 8) - 6); } // an LED away or a hundred, how much of a lamp is left
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  s.ms = next(s, 1000000), s.a = next(s, 6), s.b = (s.a + 1) % 6;
}
const wound = (s) => (s.hush < 450 ? s.from + (((s.to - s.from) * ease(div(s.hush * 16384, 450))) >> 14) : s.hush < 4400 ? s.to - ((s.to * ease(div((s.hush - 450) * 16384, 3950))) >> 14) : 0); // what a tap has left in it
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0, s.gone = Math.min(100, s.gone + d), s.at += d;
  if (s.at >= LEG) { // on round the six, and one time in four back the way it came
    const was = s.a, on = (s.b - was + 6) % 6;
    s.at -= LEG, s.a = s.b, s.b = next(s, 4) ? (s.a + on) % 6 : was, s.lean = -s.lean;
    s.face = (s.face + (s.b === was ? 32768 : s.a & 1 ? 0 : on === 1 ? 16384 : 49152)) & 65535; // the axis it turns about is another one now, and the picture must not jump
  }
  if (input && input.btnPressed && input.btnPressed[0] && s.hush > 600) s.from = wound(s), s.to = (21000 - s.k[1] * 8) * (s.to > 0 ? -1 : 1), s.hush = 0;
  else s.hush = Math.min(9999, s.hush + d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let n = 0; n < 2; n++) for (let i = 0, e = 65536; i < 256; i++, e -= (e * 4 + 128) >> 8) { // one atom is an ember. It takes a few to be bright
    const q = Math.min(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    let c = 0;
    for (let z = 2; z >= 0; z--) {
      const one = (o) => (o < 0 ? 0 : (LIGHT[l * 24 + n * 12 + o * 3 + z] * (256 - f) + LIGHT[l * 24 + 24 + n * 12 + o * 3 + z] * f) >> 8);
      c = (c << 10) | ((one(j - 1) * (256 - g) + one(j) * g) >> 8);
    }
    s.tint[n][i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, [A, B] = s.hi, L = s.lo, [TA, TB] = s.tint, [NA, NB] = s.near;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  // Where it is looked at from: down one direction, then over to the next, and always a little off, going round it
  const t = clip(div((s.at - (REST >> 1)) * 16384, LEG - REST), 0, 16384), e = ease(t), d = [0, 0, 0], one = WAY.slice(s.a * 3, s.a * 3 + 3), two = WAY.slice(s.b * 3, s.b * 3 + 3);
  let far = 0;
  for (let i = 0; i < 3; i++) d[i] = one[i] + (((two[i] - one[i]) * e) >> 14), far += ((two[i] - one[i]) * (two[i] - one[i])) >> 6;
  unit(d);
  const u = unit(cross(one, two)), v = cross(d, u), roll = turn(s, 107) + s.face, // u is what it turns about. An atom then moves along its row and never across it
    c = sine(s, roll + 16384), n = sine(s, roll), X = [0, 0, 0];
  const off = turn(s, 730), ox = (sine(s, off + 16384) * 470) >> 14, oy = (sine(s, off) * 860) >> 14;
  for (let i = 0; i < 3; i++) X[i] = (u[i] * c + v[i] * n) >> 14, d[i] += (X[i] * ox + ((v[i] * c - u[i] * n) >> 14) * oy) >> 14;
  unit(d);
  const w = (X[0] * d[0] + X[1] * d[1] + X[2] * d[2]) >> 14;
  for (let i = 0; i < 3; i++) X[i] -= (d[i] * w) >> 14;
  const Y = cross(d, unit(X));
  // The sum of it: a point goes to itself times one less so much a layer, and that much is one number for near and one for round
  const deep = 10240 + s.k[1] * 23, soft = Math.min(6144, deep >> 2); // 256 is an LED
  const thin = (t * (16384 - t)) >> 18; // how far it is between one direction and the next, 256 halfway
  const k = s.k[0], z = Math.abs(s.k[2]), lens = k < 0 ? (4614 * (256 + k)) >> 8 : 4614 + ((10905 * k * k) >> 16), near = Math.min(div(393216000, deep), ((lens + ((lens * Math.max(0, 512 - s.k[1])) >> 10)) * (320 - thin)) >> 8); // it draws near where it stops and stands off on the way, and however deep it is the back of it stays more than half as big as the middle
  const curl = (ease(Math.min(16384, div(Math.min(s.at, LEG - s.at) * 16384, 2700))) * s.lean * (500 - thin)) >> 10; // the rows are straight where it stops, and lean one way as it comes and the other as it goes
  const tap = wound(s), round = clip(((((s.k[2] * (108 + ((148 * z) >> 8))) >> 8) * 20972) >> 8) + tap + curl, -45000, 45000);
  // How long the light stays: longer when it turns fast, so that it smears and does not flicker
  const fast = ((root(far) * ((t * (16384 - t)) >> 14)) >> 14) * 8, stay = clip(166 + ((fast * (90 + (s.k[1] >> 4))) >> 12) + (s.hush < 3000 ? 30 + (s.k[1] >> 5) : 0), 166, 241), lose = clip(div((256 - stay) * s.gone, 33), 8, 200), keep = 256 - lose;
  s.gone = 0;
  const m = Math.min(3, s.k[1] >> 8), dim = (((DIM[m] * (256 - (s.k[1] - m * 256)) + DIM[m + 1] * (s.k[1] - m * 256)) >> 8) * lose) >> 8;
  const sheet = turn(s, 1600), lit = (p) => { const c = (sine(s, p) + 16384) >> 7; return 100 - ((thin * 80) >> 8) + ((((c * c) >> 8) * (200 + thin)) >> 8); };
  for (let i = 0; i < 130; i++) { // by depth, nothing at either face. A sheet of light goes through it, away for one kind and nearer for the other, and while it turns there is little but the sheet, so the rows stay clear of one another
    const a = clip(div((128 - Math.abs(i - 64) * 2) * deep * 2, soft), 0, 256);
    NA[i] = (((lit((i << 9) + sheet) * a) >> 8) * dim * 12) >> 8, NB[i] = (((lit((i << 9) + 20000 - sheet) * a) >> 8) * dim * 12) >> 8;
  }
  for (let i = 0; i < N; i++) {
    const l = L[i], a = (((A[i] << 4) | (l & 15)) * keep) >> 8, b = (((B[i] << 4) | (l >> 4)) * keep) >> 8;
    A[i] = a >> 4, B[i] = b >> 4, L[i] = (a & 15) | ((b & 15) << 4);
  }
  const add = (one, i, v) => { // twelve bits for each kind: eight of its own and four in a byte they share
    const own = s.hi[one], side = one << 2, q = Math.min(4095, ((own[i] << 4) | ((L[i] >> side) & 15)) + v);
    own[i] = q >> 4, L[i] = (L[i] & (240 >> side)) | ((q & 15) << side);
  };
  // Two lamps, one that only the one kind answers to and one for the other
  const l1 = turn(s, 1310), l2 = turn(s, 947), lampx = [8192 + ((sine(s, l1) * 7000) >> 14), 8192 - ((sine(s, l1 + 5000) * 7000) >> 14)], lampy = [16384 + ((sine(s, l2) * 13000) >> 14), 16384 - ((sine(s, l2 + 7000) * 13000) >> 14)];
  // Every atom the panel can see, a quarter of the depth at a time, because it sees more of the back than of the front
  const sort = div(4194304, deep), put = [0, 0];
  const span = (v, b, most) => { // the atoms of a row that lie within most of the middle
    if (Math.abs(b) < 64) { if (Math.abs(v) > most) put[1] = put[0] - 1; return; }
    const p = div(-most - v, b), q = div(most - v, b);
    put[0] = Math.max(put[0], Math.min(p, q)), put[1] = Math.min(put[1], Math.max(p, q));
  };
  for (let part = -2; part < 2; part++) {
    const low = (deep * part) >> 1, high = (deep * (part + 1)) >> 1, mid = (low + high) >> 1, half = (deep >> 2) + 2;
    let wide = 0, tall = 0; // how much of it the panel can see there
    for (const h of [low, mid, high]) {
      const p = Math.abs(4096 - ((h * near) >> 18)), r = Math.abs((h * round) >> 18), q = Math.max(1, (p * p + r * r) >> 12);
      wide = Math.max(wide, div(8704 * p + 16896 * r, q)), tall = Math.max(tall, div(16896 * p + 8704 * r, q));
    }
    wide += wide >> 4, tall += tall >> 4;
    const reach = (i) => (Math.abs(X[i]) * wide + Math.abs(Y[i]) * tall + Math.abs(d[i]) * half) >> 14, first = (i) => div(((d[i] * mid) >> 14) - reach(i), GAP * 256), last = (i) => div(((d[i] * mid) >> 14) + reach(i), GAP * 256);
    let c = 0; // rows run along whichever edge the most of them lie on, so there are fewest of them
    for (let i = 1; i < 3; i++) if (reach(i) > reach(c)) c = i;
    const a = (c + 1) % 3, b = (c + 2) % 3, xm = X[c] * GAP, ym = Y[c] * GAP, zm = d[c] * GAP;
    for (let i = first(a), I = last(a); i <= I; i++) for (let j = first(b), J = last(b); j <= J; j++) {
      const x0 = (i * X[a] + j * X[b]) * GAP, y0 = (i * Y[a] + j * Y[b]) * GAP, z0 = (i * d[a] + j * d[b]) * GAP;
      put[0] = first(c), put[1] = last(c);
      span(z0 - (mid << 6), zm, half << 6), span(x0, xm, wide << 6), span(y0, ym, tall << 6);
      for (let g = put[0]; g <= put[1]; g++) {
        const z = (z0 + g * zm) >> 6;
        if (z > high || z <= low) continue;
        const x = (x0 + g * xm) >> 6, y = (y0 + g * ym) >> 6, p = 4096 - ((z * near) >> 18), r = (z * round) >> 18;
        const px = ((x * p - y * r) >> 12) + 8192, py = ((x * r + y * p) >> 12) + 16384;
        if (px < 0 || py < 0 || px >= 16128 || py >= 32512) continue;
        const far = 64 + ((z * sort) >> 16), one = (i + j + g) & 1, du = (px - lampx[one]) >> 8, dv = (py - lampy[one]) >> 8, w = ((one ? NB : NA)[far] * s.fall[(du * du + dv * dv) >> 6]) >> 8, fx = px & 255, fy = py & 255, at = (py >> 8) * W + (px >> 8);
        if (w < 24) continue; // too far from its lamp to be seen
        add(one, at, (w * (256 - fx) * (256 - fy)) >> 16), add(one, at + 1, (w * fx * (256 - fy)) >> 16);
        add(one, at + W, (w * (256 - fx) * fy) >> 16), add(one, at + W + 1, (w * fx * fy) >> 16);
      }
    }
  }
  for (let i = 0; i < N; i++) {
    const q = TA[A[i]] + TB[B[i]];
    display.setPixel(i % W, i >> 6, Math.min(255, q & 1023), Math.min(255, (q >> 10) & 1023), Math.min(255, q >> 20));
  }
}
