// ===== Patternflow pattern =====
// Title:   Ajar
// Family:  light
// Idea:    A room is dark but for a door left ajar somewhere below. Its gold light comes up through sheets of darkness laid one over another, and a sheet shows only where the light happens to touch its edge. The light cools as it climbs: red by the opening, then rose and violet. It is blue where the dark begins. The opening swings from one slant to the other and wanders up and down the room, wide at one end and drawn to nothing at the other.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 689; one slow height field cut into terraces, each LED shaded by how far it is from its own sheet's edge and from the next one, which is its height over the slope
// Round:   689
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Sheets=0..4, Open=-1..1, Reach=-1..1
//
// Knob 1: Bend. How far the opening winds. At -1 it is one straight slanting bar; at 0 it bends once across the panel; at 1 it winds two or three times and the edges follow in tight folds.
// Knob 2: Sheets. How many sheets lie over the light. At 0 two or three broad ones cross the panel, far apart; at 2 there are five or six; at 4 there are ten or more, and their edges are fine lines.
// Knob 3: Open. How wide it stands. At -1 a crack, with a thread of gold in it; at 0 the gold is a streak that thins out to red; at 1 it is a broad pool, some twelfth of the panel.
// Knob 4: Reach. How far along it is open. At -1 it is one small hole and the edges close round it; at 0 it is a long leaf that comes to a point; at 1 it runs off both sides of the panel, and the light is spread thin along it.
// Buttons: K1 tap swings it wide open. The light climbs out from sheet to sheet, and over some six seconds it draws shut again.

const W = 64, H = 128, GW = 33, GH = 65, N = GW * GH; // the ground is worked out at every other LED
const TICK = 16667; // microseconds, 60 ticks a second
const LAYERS = 16, ALONG = 146; // more sheets than are ever lit; places along the opening, 128 apart
const WIDE = 9000; // a gentle slope is shaded as if it were this steep, so that no sheet lies flat and black; 65536 is one sixteenth of an LED to a sheet's 4096
// the light underneath, from the side of the opening to the middle of it, and the sheets, from the lowest up; the last is the dark of the room
const DEEP = [0xff5848, 0xff7850, 0xff9c60, 0xffc080, 0xffe0c0], PAPER = [0xff5058, 0xf04088, 0xc83cc8, 0x8044f4, 0x3c54f0, 0x000000];
// how far the clocks go in a tick, 2^32 to a turn: two for the bends, two for which side is steep, two for how far it stands open, two for where the light is, one for the glow that passes from sheet to sheet and one for their colours
const PACE = [1031600, -744700, 1150700, -843000, 535400, 600500, 262000, 801000, 1420300, 391700];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const ease = (v) => (v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16);
function root(v) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// how high the ground lies this far to the side of the middle of the opening, by 64ths of a 4096th of half the panel: a valley with a round floor
const SIDE = new Int32Array(258);
for (let i = 0; i < 258; i++) SIDE[i] = Math.floor(((root(i * i * 4096 + 429025) - 655) * 19) / 10);
const PER = new Int32Array(1024), FIRM = new Int32Array(256), FACE = new Int32Array(256); // how many LEDs there are to a sheet, by how steep the ground is, and how plain the edge and the sheet are there
for (let i = 0; i < 1024; i++) PER[i] = Math.floor(4194304 / (i * 8 + 70));
for (let i = 0; i < 256; i++) {
  const g = Math.max(0, Math.floor(4194304 / (i * 256 + 128)) - 66);
  FIRM[i] = Math.floor((g * 215) / (g + 197));
  FACE[i] = 140 + Math.floor((g * 65) / (g + 197));
}
// by sixteenths of an LED: the light on a sheet away from its edge, the shadow the next one throws on it, and the edge itself, which comes up over two LEDs
const FALL = new Int32Array(256), SHADE = new Int32Array(256), EDGE = new Int32Array(256);
for (let i = 0, a = 1 << 24, b = 1 << 24; i < 256; i++) {
  const up = ease(i * 9 + 8);
  SHADE[i] = 15 + ((ease(Math.floor((i * 256) / 160)) * 241) >> 8);
  EDGE[i] = (up * (b >> 16)) >> 8;
  FALL[i] = (((up * (5 + (((a >> 16) * 243) >> 8))) >> 8) * (256 - ((EDGE[i] * 215) >> 8))) >> 8;
  a -= Math.floor(a / 110), b -= Math.floor(b / 34);
}
// a colour between two, 256 to the whole way
function blend(p, q, t) {
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((p >> s) & 255) * (256 - t) + ((q >> s) & 255) * t) >> 8);
  return c;
}
const pot = (P, v) => {
  const k = clip(v >> 8, 0, P.length - 2);
  return blend(P[k], P[k + 1], clip(v - k * 256, 0, 256));
};
const CORE = new Uint32Array(256);
for (let i = 0; i < 256; i++) CORE[i] = pot(DEEP, i * 4);
// one more sheet lies in the opening itself, thin enough to see through: how much light it takes, by how far down the ground is
const FOLD = new Int32Array(256);
for (let i = 0; i < 256; i++) FOLD[i] = (ease(i < 130 ? i * 2 : 256 - Math.floor(((i - 130) * 256) / 70)) * 50) >> 8;
// each sheet but the first is lit along a part of its length, and is lost in the dark along the rest
const PART = new Int32Array(256);
for (let i = 0; i < 256; i++) PART[i] = (ease(((mag(128 - i) * 5) >> 1) + 4) * 360) >> 8;
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the knobs are followed over half a second
function follow(s, by) {
  const { want, is } = s;
  let moved = 0;
  for (let i = 0; i < 4; i++) {
    const d = clip(want[i] - is[i], i === 1 ? -2 * by : -by, i === 1 ? 2 * by : by);
    is[i] += d, moved |= d;
  }
  if (!moved) return;
  const k1 = is[0], k2 = is[1], k3 = is[2], k4 = is[3];
  s.a1 = 2000 + ((k1 * (k1 < 0 ? 2000 : 800)) >> 8);
  s.a2 = 520 + ((k1 * (k1 < 0 ? 400 : 900)) >> 8);
  s.f2 = 1750 + ((k1 * (k1 < 0 ? 0 : 350)) >> 8);
  s.many = k2 < 512 ? 130 + ((k2 * 205) >> 9) : 335 + (((k2 - 512) * 425) >> 9);
  s.deep = 620 + ((k3 * (k3 < 0 ? 500 : 1700)) >> 8);
  s.bowl = 200 - ((k4 * (k4 < 0 ? 2000 : 170)) >> 8);
}
function step(s) {
  const { ph, lit } = s;
  follow(s, 8);
  for (let k = 0; k < 10; k++) ph[k] = (ph[k] + PACE[k]) >>> 0;
  s.gust -= Math.floor((s.gust + 179) / 180);
  s.puff += (s.gust - s.puff) >> 4;
  s.tide = (330 * sin(ph[4] >>> 16) + 290 * sin(ph[5] >>> 16)) >> 14;
  // the light climbs from sheet to sheet
  let to = 3500 + s.tide + s.puff;
  for (let i = 0; i < LAYERS; i++) lit[i] += (to - lit[i]) >> 3, to = lit[i];
}
// every other one of n in a row, s apart, off a curve through its neighbours
function between(h, o, s, n) {
  const e = o + (n - 1) * s;
  h[o + s] = (3 * h[o] + 6 * h[o + 2 * s] - h[o + 4 * s]) >> 3;
  for (let p = o + 3 * s; p < e - s; p += 2 * s) h[p] = (9 * (h[p - s] + h[p + s]) - h[p - 3 * s] - h[p + 3 * s]) >> 4;
  h[e - s] = (3 * h[e] + 6 * h[e - 2 * s] - h[e - 4 * s]) >> 3;
}
function ground(s) {
  const { h, ph, a1, a2, f2, many, mid, skew, bed } = s, p0 = ph[0] >>> 16, p1 = ph[1] >>> 16, p2 = ph[2] >>> 16, p3 = ph[3] >>> 16;
  // which way the opening runs, some way either side of level, and how far down the panel the middle of it is
  const way = -2600 - ((5000 * sin(ph[6] >>> 15) - 2400 * sin(p1)) >> 14), ct = sin(way + 16384), st = sin(way), mouth = (2300 * sin(ph[9] >>> 15)) >> 14;
  const at = (4600 * sin(ph[7] >>> 16) + 1400 * sin(ph[4] >>> 16)) >> 14;
  // u is along the opening, 4096 to half the width of the panel: where across it the middle lies, how much steeper one side is than the other, and how high the floor is
  for (let k = 0; k < ALONG; k++) {
    const u = k * 128 - 9216, e = u - mouth;
    mid[k] = at + ((a1 * sin(((u * 900) >> 8) + p0) + a2 * sin(((u * f2) >> 8) + p1)) >> 14);
    skew[k] = -90 + ((50 * sin(((u * 700) >> 8) + p2)) >> 14);
    bed[k] = ((((e * e) >> 11) * s.bowl) >> 11) + ((480 * sin(p2 + p3 + 9000 - ((u * 1700) >> 8))) >> 14);
  }
  // the light is under the middle of it, a little to one side: sixteenths of an LED across the panel and down it
  const c = mid[(mouth + 9216) >> 7];
  s.over = 512 + ((((mouth * ct - c * st) >> 14) * 3) >> 6) + ((90 * sin(ph[7] >>> 16)) >> 14);
  s.lamp = 1024 + (((mouth * st + c * ct) >> 14) >> 4) + ((250 * sin(ph[6] >>> 16)) >> 14);
  // the ground at every fourth LED, and a curve through those for the ones between
  for (let j = 0; j < GH; j += 2) {
    const y = (j - 32) * 256;
    let o = j * GW;
    for (let i = 0, a = y * st - 4096 * ct, b = y * ct + 4096 * st; i < GW; i += 2, o += 2, a += 512 * ct, b -= 512 * st) {
      const u = (a >> 14) + 9216, k = u >> 7, f = u & 127, d = (b >> 14) - mid[k] - (((mid[k + 1] - mid[k]) * f) >> 7);
      const m = Math.min(16383, mag(d)), n = m >> 6, lean = d < 0 ? 256 - skew[k] : 256 + skew[k];
      let v = (((SIDE[n] + (((SIDE[n + 1] - SIDE[n]) * (m & 63)) >> 6)) * lean) >> 8) + bed[k] + (((bed[k + 1] - bed[k]) * f) >> 7);
      // a slow swell runs through it, so that some sheets are broad and some are hairlines
      if (m > 1500) v += (SIN[((((u * 1337) >> 8) + p3 - ((d * 8084) >> 10)) >> 6) & 1023] * Math.min(m - 1500, 4096) * (d < 0 ? 5 : 4)) >> 18;
      h[o] = v;
    }
    between(h, j * GW, 1, GW);
  }
  for (let i = 0; i < GW; i++) between(h, i, GW, GH);
  let low = 1 << 30;
  for (let o = 0; o < N; o++) if (h[o] < low) low = h[o];
  // the lowest place is always as far down as the opening is open, so the light never goes out
  s.floor = Math.max(300, s.deep + s.tide + ((s.puff * 5) >> 3));
  for (let o = 0; o < N; o++) h[o] = ((h[o] - low - s.floor) * many) >> 8;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) params.st = { h: new Int32Array(N), mid: new Int32Array(ALONG), skew: new Int32Array(ALONG), bed: new Int32Array(ALONG), wide: new Int32Array(GW), hue: new Uint32Array(256), lid: new Int32Array(256), lip: new Int32Array(256), gilt: new Int32Array(256), body: new Uint32Array(LAYERS + 1), rim: new Uint32Array(LAYERS + 1), ph: new Uint32Array(10), lit: new Int32Array(LAYERS), acc: 0, gust: 0, puff: 0, tide: 0, floor: 0, over: 512, lamp: 1024, want: new Int32Array(4), is: new Int32Array(4), a1: 0, a2: 0, f2: 0, many: 0, deep: 0, bowl: 0 };
  const s = params.st, { want } = s;
  if (first) {
    // it opens as the Lab's knobs have it, and goes from there to wherever they are
    want[0] = 0, want[1] = 512, want[2] = 0, want[3] = 15, follow(s, 2048);
    for (let k = 0; k < 10; k++) s.ph[k] = rnd32();
    for (let k = 0; k < 200; k++) step(s);
  }
  for (let i = 0; i < 4; i++) want[i] = clip(Math.floor(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 4096;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  ground(s);
}
// whether any of it would be seen
const bright = (c) => (c >> 16) > 15 || ((c >> 8) & 255) > 15 || (c & 255) > 15;

export function draw(display, params) {
  const s = params.st, { h, body, rim, wide, hue, lid, lip, gilt, lit, ph, many } = s;
  // this frame's colour of each sheet, by how high it lies, and of its edge, which takes some of the colour below, the first one gold from the opening itself; a glow passes outwards over them, and the colours come and go a little
  const pass = ph[8] >>> 16, turn = 80 + ((80 * sin(ph[9] >>> 16)) >> 14);
  // and the light itself cools to red and comes back
  const heat = 185 + ((71 * sin(ph[5] >>> 16)) >> 14);
  let last = 0;
  for (let n = 0, under = DEEP[3]; n < LAYERS; n++) {
    const l = clip(((lit[n] >> 4) * ((n ? 480 : 256) + ((95 * sin(pass - n * 13000)) >> 14))) >> 8, 0, 256), c = pot(PAPER, Math.floor((n * 76800) / many) + (n ? turn : turn >> 1));
    body[n] = blend(0, c, l);
    rim[n] = blend(0, blend(c, n === 1 ? 0xff8048 : under, n === 1 ? 170 : 150), l);
    // at its edge the opening has the colour and the light of the first sheet, and it comes to its own further down
    if (!n) for (let i = 0; i < 256; i++) {
      const k = ease(i * 3);
      hue[i] = blend(c, CORE[(i * heat) >> 8], k), lid[i] = (((70 + ((i * 130) >> 8)) * k) >> 8) - ((FOLD[i] * (i >> 1)) >> 7), lip[i] = (((FALL[60] * l) >> 8) * (256 - k)) >> 8, gilt[i] = (EDGE[60] * (256 - k)) >> 8;
    }
    if (bright(body[n]) || bright(rim[n])) last = n;
    under = c;
  }
  const depth = Math.floor(16711680 / Math.max(1, (s.floor * many) >> 8)); // so that the lowest place is 255
  const end = (last + 1) << 12;
  for (let i = 0; i < GW - 1; i++) wide[i] = 120 + ((ease(256 - ((mag(i * 32 + 16 - s.over) * 90) >> 8)) * 136) >> 8);
  for (let j = 0; j < GH - 1; j++) {
    const glow = 150 + ((ease(256 - ((mag(j * 32 + 16 - s.lamp) * 41) >> 8)) * 106) >> 8);
    for (let i = 0, o = j * GW; i < GW - 1; i++, o++) {
      const a = h[o], b = h[o + 1], c = h[o + GW], d = h[o + GW + 1];
      if (a >= end && b >= end && c >= end && d >= end) continue;
      // four LEDs share how steep it is and how much light there is
      const gx = mag(b + d - a - c), gy = mag(c + d - a - b), slope = PER[Math.min(1023, (gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3)) >> 3)];
      const per = Math.min(slope, WIDE), near = (glow * wide[i]) >> 8, flat = (a < 4096 ? per : slope) >> 8, firm = (FIRM[flat] * near) >> 8, along = i * 4 + j + (pass >> 8), core = (near * near) >> 8, face = (FACE[flat] * near) >> 8;
      const led = (x, y, v) => {
        let p, m = 0, l, w = 0;
        if (v < 0) {
          // the opening, dark under its edge
          const down = (Math.min(255, (-v * depth) >> 16) * core) >> 8;
          p = hue[down], m = rim[0], w = (gilt[down] * firm) >> 8, l = Math.min(256, (lip[down] * face + (lid[down] + ((SHADE[Math.min(255, (-v * per) >> 16)] * 90) >> 8)) * near) >> 8);
        } else {
          // a sheet, bright by its own edge and dark under the next
          const n = Math.min(LAYERS, v >> 12), part = n ? PART[(along + n * 150) & 255] : 256;
          if (part < 8) return;
          const from = Math.min(255, (((v & 4095) * per) >> 16) + (n ? 0 : 60)), to = clip((n ? per >> 4 : (per >> 5) + 60) - from, 0, 255);
          p = body[n], m = rim[n], w = (EDGE[from] * ((firm * part) >> 8)) >> 8, l = (((FALL[from] * SHADE[to]) >> 8) * ((face * part) >> 8)) >> 8;
        }
        display.setPixel(x, y, ((p >> 16) * l + (m >> 16) * w) >> 8, (((p >> 8) & 255) * l + ((m >> 8) & 255) * w) >> 8, ((p & 255) * l + (m & 255) * w) >> 8);
      };
      const ab = 3 * a + b, ba = a + 3 * b, cd = 3 * c + d, dc = c + 3 * d, x = 2 * i, y = 2 * j;
      led(x, y, (3 * ab + cd) >> 4), led(x + 1, y, (3 * ba + dc) >> 4), led(x, y + 1, (ab + 3 * cd) >> 4), led(x + 1, y + 1, (ba + 3 * dc) >> 4);
    }
  }
}
