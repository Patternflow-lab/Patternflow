// ===== Patternflow pattern =====
// Title:   Lay of the Land
// Family:  light
// Fabric:  ridges
// Idea:    One ridge of land catches the last of the light. The light lies along its crest and runs out down the slope, from pearl through orchid to indigo, and the darker ridges in front of it and behind it slide past as the land slowly rolls.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 726. Each ridge is a level across the panel bent by three slow plane waves. The ridges stand in front of one another, and how far an LED is below a crest is its height under it over the slope there
// Round:   726
// ===============================
// @matrix 64x128
// @knobs Hills=-1..1, Ridges=1..3, Turn=-1..1, Hue=-1..1
// Buttons: K1 tap rolls the land on under the light.
// Knob 1: Hills. How hilly the land is, from one long even slope to steep shoulders and hollows.
// Knob 2: Ridges. How many ridges there are, from one broad one alone to five close together.
// Knob 3: Turn. Which way is up. In the middle the ridges lie across the panel, and at the ends they stand like curtains lit from one side or the other.
// Knob 4: Hue. The colour of the light and of what it cools to, one row of five: gold, apricot, pearl, lilac and ice.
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
const INV = new Int32Array(768); // 2^20 over the root of 256 to 1023
for (let i = 0; i < 768; i++) INV[i] = Math.floor(268435456 / root((i + 256) * 65536));
const FALL = new Int32Array(257); // how the light runs out down a slope
for (let i = 0; i <= 256; i++) FALL[256 - i] = root(i * i * i) >> 4;
const SWELL = new Int32Array(256); // how it comes and goes along a crest
for (let i = 0; i < 256; i++) SWELL[i] = 102 + ((smooth(-4096, 4096, SIN[i * 4]) * 154) >> 8);
const SHORT = new Int32Array(257); // where it is dimmer it runs less far down
for (let i = 0; i <= 256; i++) SHORT[i] = Math.floor(26843546 / (3604 + 15 * i));
const WAVE = [ // the three waves that bend the land: length as 2^32 over LEDs, direction from the way up, how fast it moves on in a tick, how high in 256ths of an LED, how steep in 256ths, and how much of it there is with the first knob at the left, in the middle and at the right
  { q: 22605091, a: 95443718, v: 455700, high: 4736, steep: 157, hill: [40, 210, 352] },
  { q: 39045157, a: -477218588, v: -683600, high: 2176, steep: 124, hill: [30, 200, 246] },
  { q: 61356676, a: 835132529, v: 797500, high: 896, steep: 80, hill: [20, 200, 180] },
];
const RIDGE = [ // front to back, the lead in the middle: how far over it in LEDs, how bright and how far its light runs down in 16ths of an LED, each with the second knob at the left, in the middle and at the right; then how cool its light is, how it slants against the lead and how much of each wave it takes
  { over: [-110, -90, -50], glow: [0, 0, 118], run: [224, 224, 224], cool: 435, lean: -20, bend: [230, 180, 60] },
  { over: [-88, -34, -26], glow: [0, 159, 169], run: [352, 352, 300], cool: 282, lean: 31, bend: [256, 180, 64] },
  { over: [0, 0, 0], glow: [256, 256, 256], run: [1200, 960, 620], cool: 0, lean: 0, bend: [256, 256, 256] },
  { over: [92, 26, 20], glow: [0, 118, 128], run: [320, 320, 270], cool: 410, lean: -64, bend: [256, 205, 128] },
  { over: [120, 84, 40], glow: [0, 0, 96], run: [224, 224, 224], cool: 486, lean: 26, bend: [230, 180, 60] },
];
const GOLD = [0x000000, 0x40200c, 0xa85c1c, 0xeca444, 0xffe09c], CORAL = [0x000000, 0x4c1820, 0xb03840, 0xec7064, 0xffc0a0], PLUM = [0x000000, 0x361236, 0x7c2f72, 0xb45fa0, 0xdc9ac4], LILAC = [0x000000, 0x30205c, 0x7c5cb0, 0xbc9ce0, 0xecdcfc], PEARL = [0x000000, 0x441828, 0xb4505c, 0xf8a488, 0xffe2c0], ORCHID = [0x000000, 0x2e0f4c, 0x722e98, 0xaa5ac2, 0xd49ae0], INDIGO = [0x000000, 0x1c1452, 0x462d98, 0x7054c2, 0xa48ad8], APRICOT = [0x000000, 0x4a1818, 0xb84434, 0xf48a58, 0xffd09c];
const ROSE = [0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e], VIOLET = [0x000000, 0x2b1350, 0x5c3499, 0x8f62c4, 0xbd98dc], ICE = [0x000000, 0x10303c, 0x3088a0, 0x74ccdc, 0xd4f8f4], LAKE = [0x000000, 0x121c51, 0x22509e, 0x3c86d2, 0x90ccec];
const COOL = [ // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  [GOLD, CORAL, PLUM], [APRICOT, ROSE, VIOLET], [PEARL, ORCHID, INDIGO], [LILAC, INDIGO, LAKE], [ICE, LAKE, INDIGO],
];
const ints = (n) => new Int32Array(n);
const NX = 17, NY = 33, N = 5, LEAD = 2;
const DIST = [ints(N * NX), ints(N * NX)], DOWN = [ints(N * NX), ints(N * NX)], LIT = [ints(N * NX), ints(N * NX)]; // two rows of the land, every four LEDs: how far below each crest in 256ths of an LED, how far down its light in 256ths of the way, and how bright it is there
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), at: ints(3), sway: ints(3), own: ints(N), part: ints(N * 3), turn: 0, roam: 0, along: 0, drift: 0, run: 0, rush: 0, hue: -1000, tint: new Uint32Array(33 * 129) });

// One of 129 amounts of light in the colours of a ramp, t 256ths of the way from A to B.
function shade(A, B, t, i) {
  const n = Math.min(3, i >> 5), f = (i - n * 32) * 8;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
  return c;
}
function tint(T, k) { // every colour a ridge can have, from the light's own to the last, dark to bright
  const t = Math.min(1023, k * 2 + 512), c = t >> 8;
  for (let i = 0; i <= 128; i++) {
    const C = [0, 1, 2].map((j) => shade(COOL[c][j], COOL[c + 1][j], t & 255, i));
    for (let l = 0; l <= 32; l++) {
      const n = l > 15 ? 1 : 0, f = (l - n * 16) * 16;
      let v = 0;
      for (let b = 16; b >= 0; b -= 8) v = (v << 8) | mix((C[n] >> b) & 255, (C[n + 1] >> b) & 255, f);
      T[l * 129 + i] = v & 0xf0f0f0 ? v : 0; // under 16 the panel shows nothing
    }
  }
}
const look = (T, w, l, cool) => (w > 255 ? 0 : T[((Math.min(512, cool + ((w * 435) >> 8)) + 8) >> 4) * 129 + ((l * FALL[w]) >> 9)]); // the colour w 256ths of the way down a light as bright as l
const of3 = (a, k) => (k < 512 ? mix(a[0], a[1], k - 256) : mix(a[1], a[2], k - 512));
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.run -= (s.run + 63) >> 6, s.rush += (s.run - s.rush) >> 4; // a tap
  for (let i = 0; i < 3; i++) s.at[i] += WAVE[i].v + s.rush * (i === 1 ? -36000 : 36000), s.sway[i] += 193700;
  for (let i = 0; i < N; i++) s.own[i] += 489900;
  s.turn = (s.turn + 353200) | 0, s.roam = (s.roam + 421500) | 0, s.along = (s.along + 1025400) | 0, s.drift = (s.drift + 125300) | 0;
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
    for (let i = 0; i < 3; i++) s.at[i] = hash(seed + i), s.sway[i] = hash(seed + 3 + i);
    for (let i = 0; i < N; i++) s.own[i] = hash(seed + 6 + i);
    s.turn = hash(seed + 11) | 0, s.roam = hash(seed + 12) | 0, s.along = hash(seed + 13) | 0, s.drift = hash(seed + 14) | 0;
    for (let i = 0; i < N * 3; i++) s.part[i] = hash(seed + 15 + i);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const F = { cx: 0, cy: 0, bx: 0, by: 0, dx: ints(3), dy: ints(3), at: ints(3), hill: ints(3), wx: ints(3), wy: ints(3), on: ints(N), level: ints(N), glow: ints(N), run: ints(N), lean: ints(N), gx: ints(N), gy: ints(N), p: ints(N * 3), q: ints(N * 3), px: ints(N * 3), qx: ints(N * 3), py: ints(N * 3), qy: ints(N * 3), along: 0 }; // what is the same all over a frame
const sn = ints(3), cs = ints(3), high = ints(N);
function land(j, D, O, L) { // one row of the land, every four LEDs
  for (let i = 0; i < NX; i++) {
    const X = i * 8 - 63, Y = j * 8 - 127, up = (X * F.cx + Y * F.cy) >> 7, side = (Y * F.cx - X * F.cy) >> 7, swell = (F.along + X * F.bx + Y * F.by) | 0; // X and Y in half LEDs
    for (let w = 0; w < 3; w++) { const a = (F.at[w] + X * F.dx[w] + Y * F.dy[w]) | 0; sn[w] = sine(a), cs[w] = cosine(a); }
    for (let r = 0; r < N; r++) if (F.on[r]) {
      const o = r * 3;
      high[r] = F.level[r] + ((side * F.lean[r]) >> 8) + ((F.p[o] * sn[0] + F.q[o] * cs[0] + F.p[o + 1] * sn[1] + F.q[o + 1] * cs[1] + F.p[o + 2] * sn[2] + F.q[o + 2] * cs[2]) >> 14);
    }
    for (let r = 0; r < N; r++) if (F.on[r]) {
      const o = r * NX + i, t = r * 3;
      let h = high[r];
      if (r !== LEAD) { // no ridge covers the lead or hides behind it
        const gap = r < LEAD ? 2560 : 1024, g = (r < LEAD ? high[LEAD] - h : h - high[LEAD]) - gap, c = gap + (g > 2048 ? g : g < -2048 ? 0 : ((g + 2048) * (g + 2048)) >> 13);
        h = r < LEAD ? high[LEAD] - c : high[LEAD] + c;
      }
      h -= up;
      if (h < -5120) { D[o] = h, O[o] = 0, L[o] = 0; continue; } // no crest of this ridge comes near
      const gx = F.gx[r] - ((F.px[t] * cs[0] - F.qx[t] * sn[0] + F.px[t + 1] * cs[1] - F.qx[t + 1] * sn[1] + F.px[t + 2] * cs[2] - F.qx[t + 2] * sn[2]) >> 14), gy = F.gy[r] - ((F.py[t] * cs[0] - F.qy[t] * sn[0] + F.py[t + 1] * cs[1] - F.qy[t + 1] * sn[1] + F.py[t + 2] * cs[2] - F.qy[t + 2] * sn[2]) >> 14);
      const g = clip(gx * gx + gy * gy, 13272, 4194303), e = (23 - Math.clz32(g)) >> 1, sw = SWELL[(swell + r * 1435000000) >>> 24];
      const d = clip(((h >> 2) * (INV[(g >> (e * 2)) - 256] >> e)) >> 10, -32768, 32767); // the height over the slope
      D[o] = d, L[o] = (F.glow[r] * sw) >> 8, O[o] = d < 0 ? 0 : Math.min(4096, (d * ((SHORT[sw] * F.run[r]) >> 16)) >> 16);
    }
  }
}
function block(display, T, i, y0, D0, D1, O0, O1, L0, L1) { // four by four LEDs
  let r = 0, last = 0, solid = false;
  for (; r < N; r++) { const o = r * NX + i; if (F.on[r] && (D0[o] > -160 || D0[o + 1] > -160 || D1[o] > -160 || D1[o + 1] > -160)) break; } // the first ridge from the front that is over any of them
  if (r === N) return;
  for (last = r; last < N; last++) { const o = last * NX + i; if (F.on[last] && D0[o] >= 160 && D0[o + 1] >= 160 && D1[o] >= 160 && D1[o + 1] >= 160) { solid = last === r; break; } } // and the first that is over all of them
  if (solid) {
    const o = r * NX + i, cool = RIDGE[r].cool;
    if (O0[o] > 255 && O0[o + 1] > 255 && O1[o] > 255 && O1[o + 1] > 255) return; // its light has run out
    for (let f = 0; f < 4; f++) {
      const w0 = O0[o] * (4 - f) + O1[o] * f, l0 = L0[o] * (4 - f) + L1[o] * f, dw = O0[o + 1] * (4 - f) + O1[o + 1] * f - w0, dl = L0[o + 1] * (4 - f) + L1[o + 1] * f - l0;
      for (let m = 0, w = w0 * 4, l = l0 * 4; m < 4; m++, w += dw, l += dl) {
        const c = look(T, w >> 4, l >> 4, cool);
        if (c) display.setPixel(i * 4 + m, y0 + f, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
    return;
  }
  last = Math.min(last, N - 1);
  for (let f = 0; f < 4; f++) for (let m = 0; m < 4; m++) { // a crest crosses them
    const a = (4 - f) * (4 - m), b = (4 - f) * m, c = f * (4 - m), d = f * m;
    let left = 256, R = 0, G = 0, B = 0;
    for (let n = r; n <= last && left; n++) if (F.on[n]) {
      const o = n * NX + i, cover = clip(((D0[o] * a + D0[o + 1] * b + D1[o] * c + D1[o + 1] * d + 2560) * 205) >> 12, 0, 256);
      if (!cover) continue;
      const v = look(T, (O0[o] * a + O0[o + 1] * b + O1[o] * c + O1[o + 1] * d) >> 4, (L0[o] * a + L0[o + 1] * b + L1[o] * c + L1[o + 1] * d) >> 4, RIDGE[n].cool), t = (left * cover) >> 8;
      R += (v >> 16) * t, G += ((v >> 8) & 255) * t, B += (v & 255) * t, left -= t;
    }
    R >>= 8, G >>= 8, B >>= 8;
    if ((R | G | B) > 15) display.setPixel(i * 4 + m, y0 + f, R, G, B);
  }
}
export function draw(display, params) {
  const s = params.st, { k, tint: T } = s;
  if (s.hue !== k[3]) s.hue = k[3], tint(T, k[3]);
  const up = (2648563166 - k[2] * 3728270 - sine(s.turn) * 10194) | 0, cx = cosine(up), cy = sine(up); // the way that is up
  F.cx = cx, F.cy = cy, F.bx = -cy * 1147, F.by = cx * 1147, F.along = s.along;
  for (let i = 0; i < 3; i++) {
    const w = WAVE[i], a = (up - w.a - sine(s.sway[i]) * 13107) | 0, c = cosine(a), d = sine(a);
    F.wx[i] = c, F.wy[i] = d, F.dx[i] = Math.floor((w.q * c) / 32768), F.dy[i] = Math.floor((w.q * d) / 32768), F.at[i] = s.at[i], F.hill[i] = k[0] < 0 ? mix(w.hill[1], w.hill[0], -k[0]) : mix(w.hill[1], w.hill[2], k[0]);
  }
  const base = 1536 + ((sine(s.roam) * 3072) >> 14);
  for (let r = 0; r < N; r++) {
    const R = RIDGE[r], glow = of3(R.glow, k[1]);
    F.on[r] = glow > 5 ? 1 : 0, F.glow[r] = glow, F.run[r] = Math.floor(16777216 / of3(R.run, k[1]));
    F.level[r] = base + of3(R.over, k[1]) * 256 + ((sine(s.own[r]) * 1280) >> 14);
    F.lean[r] = r === LEAD ? 0 : R.lean + ((sine((s.own[r] + s.turn) | 0) * 64) >> 14);
    for (let w = 0; w < 3; w++) {
      const a = (s.part[r * 3 + w] + (r - LEAD) * s.drift) | 0, m = (R.bend[w] * F.hill[w]) >> 8;
      const p = (cosine(a) * m) >> 8, q = (sine(a) * m) >> 8, o = r * 3 + w, st = WAVE[w].steep;
      F.p[o] = (p * WAVE[w].high) >> 14, F.q[o] = (q * WAVE[w].high) >> 14;
      F.px[o] = (((p * st) >> 12) * F.wx[w]) >> 16, F.qx[o] = (((q * st) >> 12) * F.wx[w]) >> 16, F.py[o] = (((p * st) >> 12) * F.wy[w]) >> 16, F.qy[o] = (((q * st) >> 12) * F.wy[w]) >> 16;
    }
    F.gx[r] = (cx + ((cy * F.lean[r]) >> 8)) >> 6, F.gy[r] = (cy - ((cx * F.lean[r]) >> 8)) >> 6;
  }
  land(0, DIST[0], DOWN[0], LIT[0]);
  for (let j = 0; j < NY - 1; j++) {
    const a = j & 1, b = a ^ 1;
    land(j + 1, DIST[b], DOWN[b], LIT[b]);
    for (let i = 0; i < NX - 1; i++) block(display, T, i, j * 4, DIST[a], DIST[b], DOWN[a], DOWN[b], LIT[a], LIT[b]);
  }
}
