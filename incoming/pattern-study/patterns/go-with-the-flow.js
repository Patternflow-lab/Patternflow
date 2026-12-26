// ===== Patternflow pattern =====
// Title:   Go with the Flow
// Family:  light
// Fabric:  medusa
// Idea:    Jellyfish climb through black water, a big one close by and smaller ones behind it. Each beat of the bell runs on down the long arms after it is over, so the end of one is still leaving at the top when the next comes in from below.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 722; a bell that is brightest where it is seen edge on, and arms that repeat its beat later the further down they are
// Round:   722
// ===============================
// @matrix 64x128
// @knobs Current=-1..1, Company=0..4, Trail=-1..1, Hue=-1..1
// Buttons: K1 tap. They take fright. The bells snap shut and shoot up, and a glow runs down the arms.
// Knob 1: Current. Which way the water runs, and how hard. The bells lean into it and the arms stream away.
// Knob 2: Company. How many there are, from one alone to five.
// Knob 3: Trail. How long the arms and threads are, from a short frill to longer than the panel.
// Knob 4: Hue. The two colours, one for the bells and one for the arms.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, LAST = 120, NODES = 64; // microseconds, 60 ticks a second; ticks a fright lasts; places along an arm, one every 4 LEDs
const GO = [9684000, 1840000, 1259000, 4067000, 8716000, 4842000], FROM = [0, 0, 0, 0, 0, 0]; // slow clocks, 4294967296ths of a turn in a tick: the beat, how far across they are, how they lean, how the arms curl, how the arms turn edge on, and how the threads curl
const SIZE = [4736, 2560, 1536, 1984, 1536], BRIGHT = [270, 225, 185, 216, 205]; // half the width of each of five bells, 128ths of an LED, and how brightly it is lit, 256ths
const CLIMB = [660000, 660000, 660000, 627000, 519000], AT = [1372323840, 147783680, 2535325696, 1412235264, 234356736]; // how fast each climbs, 4294967296ths of its way in a tick, and where on it each starts
const ACROSS = [-7, 11, 20, 20, -18], SEED = [9001, 30011, 51007, 17011, 40009]; // where it climbs, LEDs from the middle, and what sets it apart from the others
const sqrt = (v) => { let r = 0; for (let b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const SIDE = [128, -128, 32]; // which side of the middle it climbs on, one time after another
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const PAIR = [ // what a level of light looks like going up, the bells and then the arms, for seven places of the last knob
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc]],
];
const ints = (n) => new Int32Array(n);
const ease = (u) => (u * u * (768 - 2 * u)) >> 16; // 0 to 256, slow at both ends
const over = (v, a, b) => ease(clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256)); // how far v is from a to b, eased
const FADE = ints(256); // 256 halved again and again, 32 steps to every 2.718th part
for (let i = 0, e = 65536; i < 256; i++) FADE[i] = e >> 8, e = Math.floor((e * 63520) / 65536);
const ROUND = ints(257), WIDER = ints(257), HEM = ints(257), RIB = ints(257), CORE = ints(161), EDGE = ints(1024), BAND = ints(363); // by how far out on the bell a place is, 256ths: the outline, one over it, the hem with its lobes, and the ribs. Then the glow in the middle by the square of the distance, an arm from its middle to its edge, and a soft band by how far off it is
for (let i = 0, a = 0; i < 257; i++) {
  while (a < 16384 && sin(a) < i * 64) a += 16; // the angle round the bell, 65536ths of a turn
  const r = sqrt(65536 - i * i), c = 128 + (sin(a * 10 + 16384) >> 7);
  ROUND[i] = r, WIDER[i] = Math.min(65535, Math.floor(65536 / Math.max(1, r))), HEM[i] = (r * (256 + ((sin(a * 12 + 16384) * 26) >> 14))) >> 8, RIB[i] = (c * c * c) >> 16;
}
for (let i = 0; i < 161; i++) CORE[i] = ((256 - over(sqrt(i * 512), 26, 269)) * 159) >> 8;
for (let i = -512; i < 512; i++) EDGE[i & 1023] = ((256 - over(Math.abs(i), 90, 294)) * (184 + (i >> 2))) >> 8; // one edge of an arm is brighter than the other
for (let i = 0; i < 363; i++) BAND[i] = FADE[Math.min(255, (i * i) >> 9)];
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), up: new Uint32Array(5), lap: ints(5), ring: 999, hue: -1000, bell: new Uint8Array(W * H), arms: new Uint8Array(W * H), beat: ints(NODES), path: ints(NODES), one: new Uint32Array(256), two: new Uint32Array(256) });

// The colours of 256 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 256; i++) {
    const n = i >> 6, f = (i & 63) * 4;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 12 ? c : 0; // under what the panel shows
  }
}
const three = (a, b, c, k) => (k < 0 ? mix(b, a, -k) : mix(b, c, k));
const shut = (b) => (16384 - sin(b - ((sin(b) * 7301) >> 14) + 16384)) >> 7; // how far a bell is closed at a place in its beat, 0 to 256: quick to close and slow to open
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  for (let i = 0; i < 5; i++) { const was = s.up[i]; s.up[i] += CLIMB[i]; if (s.up[i] < was) s.lap[i] = (s.lap[i] + 1) % 3; } // out at the top, in again from below
  if (s.ring < 999) s.ring++;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    for (let i = 0; i < 6; i++) s.ph[i] = FROM[i] + (Math.floor(Math.random() * 4294967296) >>> 5); // near the pose it opens best in, never quite the same
    s.up.set(AT), s.k.set(s.want);
  }
  const tap = input && input.btnPressed;
  if (tap && tap[0]) s.ring = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function jellyfish(s, j, bright) {
  const { k, bell, arms, beat, path } = s, S = SIZE[j], at = (c) => (s.ph[c] >>> 16) + SEED[j] * (2 * c + 3), inv = Math.floor(16777216 / S);
  const age = s.ring, scare = age < LAST ? (age < 10 ? age * 25 : 256 - over(age, 24, LAST)) : 0; // how frightened it is, 256ths
  const now = at(0), pul = Math.max(shut(now), scare), reach = (S * three(230, 850, 1640, k[2])) >> 8, f = s.up[j] >>> 16;
  const lean = ((sin(at(2)) * 3129) >> 14) + ((k[0] * 5200) >> 8), si = sin(lean), co = sin(lean + 16384), away = ((si * 205) >> 8) + k[0] * 26; // and how far the arms are swept to one side for every LED down
  const way = 16384 + ((S * 1331) >> 8), cy = 16384 + ((S * 307) >> 8) - ((f * way) >>> 16) - ((((S * 26) >> 8) * sin(now - 12500)) >> 14) - ((S * scare) >> 9); // it climbs, and a little more with every beat
  if (f > 60000) bright = (bright * (65535 - f)) >> 13;
  const sway = at(1), wander = (S * 77) >> 8, cx = 4096 + ACROSS[j] * SIDE[s.lap[j]] + ((wander * sin(sway)) >> 14) + ((k[0] * 700) >> 8);
  const R = (S * (266 - ((pul * 61) >> 8))) >> 8, D = (S * (205 + ((pul * 67) >> 8))) >> 8, hem = (S * (51 + ((pul * 26) >> 8))) >> 8; // half the bell's width, its height, and how far its near edge hangs down
  const iR = Math.floor(16777216 / R), iD = Math.floor(16777216 / D), iE = Math.floor(16777216 / (154 + ((S * 44) >> 8))), iL = Math.floor(2097152 * 7 / S), iG = Math.floor(4194304 * 14 / S), iB = Math.floor(4194304 * 26 / S), lip = (S * 36) >> 8, rear = (hem * 205) >> 8, low = ((hem * 282) >> 8) + 128, tall = -D - 128, soft = 154 + ((S * 44) >> 8), middle = (D * 102) >> 8, deep = (D * 106) >> 8, broad = (S * 103) >> 8, slim = (S * 55) >> 8, inner = Math.min(248, ((200 + ((pul * 110) >> 8)) * bright) >> 8);
  const full = three(28, 48, 58, k[2]), loose = three(70, 87, 170, k[2]), wave = Math.floor(6141440 / S), here = (wander * sin(sway)) >> 14, high = Math.max(0, (-cy - S) >> 9);
  for (let n = high; n < NODES && n * 512 < 16896 + S - cy; n++) { // the beat and the way it swam, later the further down, asked every 4 LEDs
    const d = n * wave;
    beat[n] = Math.max(shut(now - d), scare), path[n] = cx - here + ((wander * sin(sway - ((d * 49) >> 8))) >> 14) - ((n * away) >> 5);
  }
  const glow = (d) => { if (age >= LAST) return 0; const g = Math.abs(d - age * 200) >> 3; return g < 256 ? (FADE[Math.min(255, (g * g) >> 9)] * (LAST - age)) >> 6 : 0; }; // the light a fright sends down the arms
  for (let i = 0; i < 4; i++) { // the arms
    const L = (reach * (205 + ((SEED[j] * (i + 3)) & 63))) >> 8, iS = Math.floor(16777216 / L), base = ((R * (i * 2 - 3)) * 40) >> 8, from = cy + ((base * si) >> 14), turn = at(4) - i * 23989, curl = at(3) - i * 19817, side = i & 1 ? 128 : -128;
    let c0 = 0, w0 = 0, i0 = 0, l0 = 0;
    for (let n = Math.max(0, -from >> 9), was = 0; n < NODES; n++, was = 1) {
      const d = n * 512, t = Math.min(256, (d * iS) >> 16), a = n * inv; // how far down, in 256ths of the way and in 32768ths of half a bell
      const w = 90 + ((((S * (full - ((t * (full - 9)) >> 8))) >> 8) * (192 + ((sin(((a * 54238) >> 15) - turn) * 115) >> 14))) >> 8), iW = Math.floor(65536 / w); // half its width, which turns edge on and back
      const c = path[n] + ((((base * (256 - ((beat[n] * 77) >> 8))) >> 8) * (256 - ((t * 90) >> 8))) >> 8) + ((((S * (26 + ((t * loose) >> 8))) >> 8) * sin(((a * 16166) >> 15) - curl)) >> 14);
      let l = (((bright * 150) >> 8) * (256 - t) * Math.min(256, 85 + t * 11)) >> 16;
      l = Math.min(248, l + ((l * glow(d)) >> 8));
      if (was) for (let y = Math.max(0, (from + d - 385) >> 7), last = Math.min(H - 1, (from + d - 1) >> 7); y <= last; y++) {
        const f = y * 128 - from - d + 512, mid = c0 + (((c - c0) * f) >> 9), half = ((w0 + (((w - w0) * f) >> 9)) * 294) >> 8, thin = i0 + (((iW - i0) * f) >> 9), light = l0 + (((l - l0) * f) >> 9);
        const x0 = Math.max(0, (mid - half + 127) >> 7), end = Math.min(W - 1, (mid + half) >> 7), go = side * thin;
        for (let x = x0, p = y * W + x0, m = ((x0 * 128 - mid) >> 1) * (go >> 6); x <= end; x++, p++, m += go) bell[p] += ((255 - bell[p]) * ((light * EDGE[(m >> 8) & 1023]) >> 8)) >> 8; // light on light, never past full
      }
      if (t > 250 || from + d > 16384) break;
      c0 = c, w0 = w, i0 = iW, l0 = l;
    }
  }
  for (let i = 0; i < 4; i++) { // the threads round the hem
    const L = (reach * (269 + ((SEED[j] * (i + 7)) & 63))) >> 8, iS = Math.floor(16777216 / L), base = (S * sin((i * 2 - 3) * 4096)) >> 14, from = cy + ((base * si) >> 14), curl = at(5) - i * 22946;
    let c0 = 0, l0 = 0;
    for (let n = Math.max(0, -from >> 9), was = 0; n < NODES; n++, was = 1) {
      const d = n * 512, t = Math.min(256, (d * iS) >> 16);
      const c = path[n] + ((((base * (256 - ((beat[n] * 61) >> 8))) >> 8) * (256 - ((t * 56) >> 8))) >> 8) + ((((S * t) >> 10) * sin(((t * 62584) >> 8) - curl)) >> 14);
      let l = (bright * 102 * (256 - t)) >> 16;
      l = Math.min(200, l + ((l * glow(d)) >> 8));
      if (was) for (let y = Math.max(0, (from + d - 385) >> 7), last = Math.min(H - 1, (from + d - 1) >> 7); y <= last; y++) {
        const f = y * 128 - from - d + 512, mid = c0 + (((c - c0) * f) >> 9), light = l0 + (((l - l0) * f) >> 9);
        for (let x = Math.max(0, (mid - 32) >> 7), end = Math.min(W - 1, (mid + 160) >> 7); x <= end; x++) { const m = Math.max(0, 160 - Math.abs(x * 128 - mid)), p = y * W + x; bell[p] += ((255 - bell[p]) * ((light * m) >> 7)) >> 8; }
      }
      if (t > 250 || from + d > 16384) break;
      c0 = c, l0 = l;
    }
  }
  const ac = (D * co) >> 14, as = (R * Math.abs(si)) >> 14, tip = sqrt(ac * ac + as * as), reachX = Math.floor((R * D) / tip) + 256, slope = ((((co * si) >> 14) * ((R * R - D * D) >> 8)) / ((tip * tip) >> 8)) | 0, iT = Math.floor(16777216 / (tip + 160)); // the dome as an ellipse that leans: how high it goes, how wide, and which way its middle runs
  const least = (cx - ((R * 290) >> 8)) >> 7, most = (cx + ((R * 290) >> 8)) >> 7;
  for (let y = Math.max(0, (cy - tip - 128) >> 7), end = Math.min(H - 1, (cy + as + low + 127) >> 7); y <= end; y++) {
    const dy = y * 128 - cy;
    let x0 = least, x1 = most;
    if (dy < -as - 128) { const m = cx + ((dy * slope) >> 14), w = (reachX * ROUND[Math.min(256, (-dy * iT) >> 16)]) >> 8; x0 = Math.max(x0, (m - w) >> 7), x1 = Math.min(x1, (m + w + 127) >> 7); }
    x0 = Math.max(0, x0), x1 = Math.min(W - 1, x1);
    for (let x = x0, along = (x0 * 128 - cx) * co + dy * si, fall = dy * co - (x0 * 128 - cx) * si; x <= x1; x++, along += co * 128, fall -= si * 128) {
      const v = fall >> 14; // down from the hem line
      if (v > low || v < tall) continue;
      const u = Math.abs(along >> 14), q = (u * iR) >> 16; // out from the axis
      if (q > 286) continue;
      const c = Math.min(256, q), r = ROUND[c], up = v + ((D * r) >> 8), down = ((hem * HEM[c]) >> 8) - v;
      if (up < -128 || down < -128) continue;
      const h = v < 0 ? Math.min(256, (-v * iD) >> 16) : 0, within = Math.min(up, ((R * ROUND[h]) >> 8) - u + 128);
      if (within < -128) continue;
      let e = down + 154 < soft ? ease(((down + 154) * iE) >> 16) : 256;
      if (within < 320) e = (e * ease(((within + 128) * 146) >> 8)) >> 8;
      let l = 33 + ((FADE[Math.min(255, (Math.max(0, within) * iL) >> 16)] * 107) >> 8) + (h >> 3) + ((RIB[Math.min(256, (c * WIDER[h]) >> 8)] * (256 - h) * 56) >> 16); // thin all over, thick where it is seen edge on, and ribbed
      const near = Math.abs(down - lip), far = Math.abs(v + ((rear * r) >> 8)), p = y * W + x; // the hem in front and behind
      if (near < broad) l += (BAND[(near * iG) >> 16] * 102) >> 8;
      if (far < slim) l += (BAND[(far * iB) >> 16] * 56) >> 8;
      l = (e * l) >> 8;
      let o = bell[p], z = arms[p];
      if (o | z) { const thru = 256 - ((e * 150) >> 8); o = (o * thru) >> 8, z = (z * thru) >> 8; } // it hides some of what is behind it
      bell[p] = o + (((255 - o) * Math.min(248, (l * bright) >> 8)) >> 8);
      if (q < 150 && Math.abs(v + middle) < deep) { // the glow inside
        const a = (q * 492) >> 8, b = (Math.abs(v + middle) * iD * 11) >> 18, m = (a * a + b * b) >> 9;
        if (m < 161) z += ((255 - z) * ((CORE[m] * inner) >> 8)) >> 8;
      }
      arms[p] = z;
    }
  }
}
export function draw(display, params) {
  const s = params.st, { k, bell, arms, one, two } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1535, (k[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  bell.fill(0), arms.fill(0);
  const many = 256 + k[1]; // 256ths of a jellyfish
  for (let j = 4; j >= 0; j--) { const there = clip(many - j * 256, 0, 256); if (there) jellyfish(s, j, (BRIGHT[j] * there) >> 8); }
  for (let p = 0; p < W * H; p++) if (bell[p] | arms[p]) {
    let c = one[bell[p]];
    const z = two[arms[p]];
    if (c && z) { let sum = 0; for (let b = 16; b >= 0; b -= 8) { const m = (c >> b) & 255, n = (z >> b) & 255; sum = (sum << 8) | (m + n - ((m * n) >> 8)); } c = sum; } else c |= z;
    if (c) display.setPixel(p % W, p >> 6, c >> 16, (c >> 8) & 255, c & 255);
  }
}
