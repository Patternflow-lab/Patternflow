// ===== Patternflow pattern =====
// Title:   Lay of the Land
// Family:  light
// Fabric:  ridges
// Idea:    The sun has just gone behind the hills. It still burns along the farthest crest, and below it the hills stand one in front of another with mist at the foot of each, dark along their tops and paler the farther off. The near ones slide past faster than the far ones.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 726. Each ridge is a crest line of three sines that moves along at its own speed. The mist on a slope is measured from the crest in front of it, thins out under the slope's own crest and has the colour of its distance, and the glow in the sky is measured from the highest crest and flattens out as it rises
// Round:   726
// ===============================
// @matrix 64x128
// @knobs Hills=-1..1, Ridges=1..3, Turn=-1..1, Hue=-1..1
// Buttons: K1 tap carries you a stretch further along the hills.
// Knob 1: Hills. How hilly the land is, from low even downs to steep peaks and passes.
// Knob 2: Ridges. How many ridges there are, from one alone under a wide sky to six close together.
// Knob 3: Turn. Which way is up. In the middle the ridges lie across the panel, and at the ends they stand on their side and the light comes in from the left or the right.
// Knob 4: Hue. The hour, five skies with the land that goes with them: red over wine, amber over lilac, orange over blue and teal, gold over sea green, and moonlight over blue.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const smooth = (a, b, v) => { const t = clip(Math.trunc(((v - a) * 256) / (b - a)), 0, 256); return (t * t * (768 - 2 * t)) >> 16; }; // 0 at a, 256 at b
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 65536; b >= 1; b /= 2) if ((r + b) * (r + b) <= v) r += b; return r; };
const NORM = new Int32Array(256); // across a crest instead of straight up from it: 256 over the root of 1 + slope squared, the slope in 32nds
for (let i = 0; i < 256; i++) NORM[i] = Math.floor(65536 / root(65536 + i * i * 64));
const FALL = new Int32Array(257), MIST = new Int32Array(385); // how the glow runs out up the sky and how the mist does up a slope
for (let i = 0; i <= 256; i++) { const u = 256 - i; FALL[i] = (((((u * u) >> 8) * (179 + ((u * 77) >> 8))) >> 8) * (216 + Math.min(40, i * 3))) >> 8; }
for (let i = 0; i <= 384; i++) MIST[i] = 256 - ((smooth(0, 128, i) * 164 + smooth(192, 384, i) * 76) >> 8); // thick at the foot, then an even dusk, and dark where no hill is near in front
const RISE = new Int32Array(256); // how the glow flattens out with the height over the crest, in quarters of an LED
for (let i = 0; i < 256; i++) RISE[i] = (smooth(0, 176, i) * 205) >> 8;
const WAVE = [ // the three sines of a crest: length as 2^32 over LEDs, how fast it moves on in a tick, how high in 256ths of an LED
  { q: 28633115, v: 2430000, high: 3328 }, { q: 55063684, v: 3927000, high: 1280 }, { q: 104755299, v: 7718000, high: 720 },
];
const RIDGE = [ // front to back: how high it stands in LEDs with the second knob at the left, in the middle and at the right, and how near it is in 256ths
  { over: [-160, -72, -62], near: 435 }, { over: [-140, -53, -45], near: 384 }, { over: [-132, -34, -27], near: 307 },
  { over: [-12, -15, -9], near: 256 }, { over: [-58, 5, 9], near: 205 }, { over: [-110, -46, 26], near: 164 },
];
const HUES = [ // five skies, dark to bright, and after each the hills, front to back
  [0x0a0512, 0x100616, 0x40183c, 0x8c3048, 0xe06048, 0xffa878, 0xffe4c8, 0x0a0406, 0x34101e, 0x781c40, 0xb03860, 0xd87090, 0xe0a0b0],
  [0x080512, 0x0e0717, 0x341c38, 0x7c3c40, 0xe08840, 0xffc478, 0xfff0d0, 0x08050c, 0x20103c, 0x4c2488, 0x7848c0, 0xa480dc, 0xbca8e0],
  [0x030614, 0x050a17, 0x182850, 0x64486c, 0xdc7c6c, 0xffbe8c, 0xffeed6, 0x040c0e, 0x0a3438, 0x127c7c, 0x20a8b0, 0x58a8d8, 0x90b8e0],
  [0x020a0e, 0x041017, 0x0c3444, 0x405c58, 0xd8a050, 0xffd084, 0xfff2d4, 0x030906, 0x083424, 0x107450, 0x20a47c, 0x60c4a4, 0x98ccb8],
  [0x030614, 0x050a17, 0x182c58, 0x3c6098, 0x90b8d8, 0xd0e8f0, 0xf8fcff, 0x04060c, 0x0a1c40, 0x144890, 0x2874c8, 0x60a8e8, 0x98c0ec],
];
const ints = (n) => new Int32Array(n);
const N = 6, NT = 152, MID = 76, NX = 17, NY = 33; // the land is worked out along the crests, an entry an LED, and then at every fourth LED of the panel
const CREST = ints(N * NT), LEAN = ints(N * NT), GLOW = ints((N + 1) * NT), REACH = ints((N + 1) * NT), TOP = ints(NT); // how high each crest is in 256ths of an LED, its NORM, how bright the mist in front of it is there, 65536 over how far that reaches, and the highest crest of all. The last of the seven is the sky
const UNDER = [ints(N * NX), ints(N * NX)], WAY = [ints((N + 1) * NX), ints((N + 1) * NX)], LIT = [ints((N + 1) * NX), ints((N + 1) * NX)]; // two rows of places on the panel: how far each is under each crest in 256ths of an LED, how far it is on the mist's way up from the ridges in front in 4096ths, and how bright that mist is
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), part: ints(N * 3), own: ints(N), turn: 0, roam: 0, along: 0, run: 0, rush: 0, hue: -1000, tint: new Uint32Array((N + 1) * 129) });
const of3 = (a, k) => (k < 512 ? mix(a[0], a[1], k - 256) : mix(a[1], a[2], k - 512));
function tint(T, k) { // 129 amounts of light in the colour of each ridge and of the sky at this hour
  const t = clip(k * 2 + 482, 0, 1023), A = HUES[t >> 8], B = HUES[(t >> 8) + 1]; // the third sky where the knob opens, at 0.06
  const at = (n, b) => mix((A[n] >> b) & 255, (B[n] >> b) & 255, t & 255);
  for (let r = 0; r <= N; r++) for (let i = 0; i <= 128; i++) {
    const v = i * 12, n = Math.min(5, v >> 8), f = v - n * 256;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) c = (c << 8) | (r < N ? (at(7 + r, b) * i) >> 7 : mix(at(n, b), at(n + 1, b), f));
    T[r * 129 + i] = c & 0xf0f0f0 ? c : 0; // under 16 the panel shows nothing
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.run -= (s.run + 63) >> 6, s.rush += (s.run - s.rush) >> 4; // a tap
  for (let r = 0; r < N; r++) {
    for (let w = 0; w < 3; w++) s.part[r * 3 + w] += WAVE[w].v + s.rush * 24000; // the same crest at every distance, only smaller, so the far ones go by slower
    s.own[r] += 683567;
  }
  s.turn = (s.turn + 569639) | 0, s.roam = (s.roam + 512675) | 0, s.along = (s.along + 3130000) | 0;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    s.turn = hash(seed) | 0, s.roam = hash(seed + 1) | 0, s.along = hash(seed + 2) | 0;
    for (let i = 0; i < N; i++) s.own[i] = hash(seed + 3 + i);
    for (let i = 0; i < N * 3; i++) s.part[i] = hash(seed + 3 + N + i);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const F = { cx: 0, cy: 0, flat: 0 };
function places(j, P, Z, L) { // one row of them
  for (let i = 0; i < NX; i++) {
    const X = i * 8 - 63, Y = j * 8 - 127, U = (X * F.cx + Y * F.cy) >> 7, V = ((Y * F.cx - X * F.cy) >> 7) + MID * 256, t = V >> 8, f = V & 255; // X and Y in half LEDs
    let near = 16384, r = 0;
    for (; r < N && near > -3072; r++) { // well under a crest, all behind it is hidden
      const o = r * NT + t, q = r * NX + i, p = ((mix(CREST[o], CREST[o + 1], f) - U) * LEAN[o]) >> 8, e = 2048 - Math.abs(p + near);
      P[q] = p, Z[q] = ((near + clip(2560 - p, 0, 2560)) * REACH[o]) >> 12, L[q] = GLOW[o]; // a hill is dark in the ten LEDs under its own top
      near = Math.min(-p, near) - (e > 0 ? (e * e) >> 13 : 0); // softly where two crests meet
    }
    if (r < N || near < -3072) continue;
    const e = mix(TOP[t], TOP[t + 1], f), h = U - e, o = N * NT + t, q = N * NX + i;
    Z[q] = ((h + (((e - F.flat) * RISE[clip(h >> 6, 0, 255)]) >> 8)) * REACH[o]) >> 12, L[q] = GLOW[o];
  }
}
const look = (T, r, z, l) => T[r * 129 + ((l * (r < N ? MIST[clip(z >> 5, 0, 384)] : FALL[clip(z >> 4, 0, 256)])) >> 9)];
function block(display, T, i, y0, P0, P1, Z0, Z1, L0, L1) { // four by four LEDs
  let r = 0, last = 0;
  for (; r < N; r++) { const o = r * NX + i; if (P0[o] > -160 || P0[o + 1] > -160 || P1[o] > -160 || P1[o + 1] > -160) break; } // the first ridge from the front that is over any of them
  for (last = r; last < N; last++) { const o = last * NX + i; if (P0[o] >= 160 && P0[o + 1] >= 160 && P1[o] >= 160 && P1[o + 1] >= 160) break; } // and the first that is over all of them, or the sky
  if (last === r) {
    const o = r * NX + i;
    if (r === N && Z0[o] > 4095 && Z0[o + 1] > 4095 && Z1[o] > 4095 && Z1[o + 1] > 4095) return; // the glow does not come this far
    for (let f = 0; f < 4; f++) {
      const z0 = Z0[o] * (4 - f) + Z1[o] * f, l0 = L0[o] * (4 - f) + L1[o] * f, dz = Z0[o + 1] * (4 - f) + Z1[o + 1] * f - z0, dl = L0[o + 1] * (4 - f) + L1[o + 1] * f - l0;
      for (let m = 0, z = z0 * 4, l = l0 * 4; m < 4; m++, z += dz, l += dl) {
        const c = look(T, r, z >> 4, l >> 4);
        if (c) display.setPixel(i * 4 + m, y0 + f, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
    return;
  }
  for (let f = 0; f < 4; f++) for (let m = 0; m < 4; m++) { // a crest crosses them
    const a = (4 - f) * (4 - m), b = (4 - f) * m, c = f * (4 - m), d = f * m;
    let left = 256, R = 0, G = 0, B = 0;
    for (let n = r; n <= last && left; n++) {
      const o = n * NX + i, cover = n === last ? 256 : clip(((P0[o] * a + P0[o + 1] * b + P1[o] * c + P1[o + 1] * d) >> 4) + 128, 0, 256);
      if (!cover) continue;
      const v = look(T, n, (Z0[o] * a + Z0[o + 1] * b + Z1[o] * c + Z1[o + 1] * d) >> 4, (L0[o] * a + L0[o + 1] * b + L1[o] * c + L1[o + 1] * d) >> 4), t = (left * cover) >> 8;
      R += (v >> 16) * t, G += ((v >> 8) & 255) * t, B += (v & 255) * t, left -= t;
    }
    R >>= 8, G >>= 8, B >>= 8;
    if ((R | G | B) > 15) display.setPixel(i * 4 + m, y0 + f, R, G, B);
  }
}
export function draw(display, params) {
  const s = params.st, { k, tint: T } = s;
  if (s.hue !== k[3]) s.hue = k[3], tint(T, k[3]);
  const up = (3292808738 - k[2] * 3728270 - sine(s.turn) * 6554) | 0, cx = cosine(up), cy = sine(up), side = Math.abs(k[2]); // the way that is up
  const hill = k[0] < 0 ? mix(256, 51, -k[0]) : mix(256, 461, k[0]), base = (sine(s.roam) * 1536) >> 14;
  let flat = -65536; // where the glow is level
  for (let t = 0; t < NT; t++) TOP[t] = -65536;
  for (let r = 0; r <= N; r++) {
    const R = RIDGE[r], o = r * NT;
    if (r < N) {
      const level = base + of3(R.over, k[1]) * 256 + ((sine(s.own[r]) * 1024) >> 14);
      flat = Math.max(flat, level);
      const q = [0, 1, 2].map((w) => Math.floor((WAVE[w].q * 256) / R.near)), h = [0, 1, 2].map((w) => (((WAVE[w].high * hill) >> 8) * R.near) >> 8), a = [0, 1, 2].map((w) => s.part[r * 3 + w] - q[w] * MID);
      for (let t = 0; t < NT; t++) {
        const c = level + ((sine((a[0] + q[0] * t) | 0) * h[0] + sine((a[1] + q[1] * t) | 0) * h[1] + sine((a[2] + q[2] * t) | 0) * h[2]) >> 14);
        CREST[o + t] = c;
        if (c > TOP[t]) TOP[t] = c;
      }
      for (let t = 0; t < NT; t++) LEAN[o + t] = NORM[Math.min(255, Math.abs(CREST[o + Math.min(t + 1, NT - 1)] - CREST[o + Math.max(t - 1, 0)]) >> 4)];
    }
    const far = (r < N ? 16 : of3([62, 46, 42], k[1])) * (256 - ((side * 90) >> 8)), lo = r < N ? 154 : 192, hi = 282; // it reaches less far when they stand on their side, with half as much room
    for (let t = 0; t < NT; t++) {
      const sw = 122 + ((smooth(-16384, 16384, sine((s.along + r * 1572000000 + (t - MID) * 41297763) | 0)) * 134) >> 8);
      GLOW[o + t] = sw, REACH[o + t] = Math.floor(16777216 / ((far * mix(lo, hi, sw)) >> 8));
    }
  }
  F.cx = cx, F.cy = cy, F.flat = flat;
  places(0, UNDER[0], WAY[0], LIT[0]);
  for (let j = 0; j < NY - 1; j++) {
    const a = j & 1, b = a ^ 1;
    places(j + 1, UNDER[b], WAY[b], LIT[b]);
    for (let i = 0; i < NX - 1; i++) block(display, T, i, j * 4, UNDER[a], UNDER[b], WAY[a], WAY[b], LIT[a], LIT[b]);
  }
}
