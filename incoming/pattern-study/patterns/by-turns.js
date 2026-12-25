// ===== Patternflow pattern =====
// Title:   By Turns
// Family:  light
// Fabric:  slats
// Idea:    Strips of clear film in two colours lean across each other, amber one way and plum the other. Every one is twisted along its length and keeps turning, so what is a wide pane here is a bright thread a little further on. In little light the amber sinks to crimson and the plum to violet, and where one passes over the other they add up to rose and gold.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 709
// Round:   709
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Strips=0..4, Cross=-1..1, Meet=-1..1
//
// Knob 1: Twist. How much they are twisted. At -1 not at all, and they are straight panes of coloured glass that open and close; at 0 a strip has one or two narrow places on the panel; at 1 it is wound so tight that it comes apart there, and loose petals of film are left.
// Knob 2: Strips. How many there are. At 0 one wide one of each colour; at 2 two or so; at 4 a fine mesh of them.
// Knob 3: Cross. How they lie. At 0 they lean a little and cross in tall diamonds; at 1 they lean far over, and it is a lattice; at -1 they are bent round the middle of the panel, and it is one big flower, never the same on both sides.
// Knob 4: Meet. What happens where they cross. At 0 the two add up; at -1 nearly all the light is there, and the strips are only just seen in the dark; at 1 the amber goes in front, and hides the plum behind it.
// Buttons: K1 tap sends half a turn up every strip.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 14, MID = 6; // strips of one colour there are tables for, and the one at the middle of the panel
const LONG = 128; // how long a strip's table is, in LEDs
const WIDE = [28160, 22016, 16384, 9728, 5376]; // from one strip to the next of its colour at the five whole settings of K2, in 256ths of an LED
const FILMS = [[220, 132, 68], [172, 48, 84]], DEEP = [[204, 34, 36], [96, 24, 100]], MEET = [14, 60, 24], WALL = [14, 11, 28]; // the two films in full light, what they lean to in little light, what is added where one lies on the other, and the wall
const WAVES = 3, LAST = 114; // half turns on the way at once, and the ticks one takes to leave the panel

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
// how near a strip is to facing us when it has turned this far, 0 to 512
const look = (th) => {
  const c = sin(th + 16384);
  return (c < 0 ? -c : c) >> 5;
};
const root = (n) => Math.floor(Math.sqrt(n));
// how wide a strip looks by the cosine of its turn, never quite a line; and by the square of the slope of an edge, how much nearer it is than it is along the row, and how far out it can still touch an LED
const OPEN = new Int32Array(513), EVEN = new Int32Array(1025), REACH = new Int32Array(256);
for (let i = 0; i <= 512; i++) OPEN[i] = root(i * i * 61 + 786432);
for (let i = 0; i <= 1024; i++) EVEN[i] = Math.min(255, Math.floor(2048 / root(64 + i)));
for (let i = 1; i < 256; i++) REACH[i] = Math.floor(52000 / i);
// how a strip shines as it turns, by how far it has (128 steps) and the place across it (64): one gleam, a little more light at the edges, and more all over the nearer it is to standing on edge
const GLEAM = new Uint8Array(128 * 64);
for (let a = 0; a < 128; a++) {
  const d = 4096 - OPEN[look(a * 512 + 256)], thick = (((d * d) >> 12) * 90) >> 12;
  for (let q = 0; q < 64; q++) {
    const c = Math.max(0, sin(a * 512 + 10125 + (q * 2 - 63) * 182)), w = (c * c) >> 14, g = Math.min(255, (w * w) >> 20), e = q * 2 - 63;
    GLEAM[a * 64 + q] = Math.min(255, ((g * 160) >> 8) + ((e * e * 70) >> 12) + thick);
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const SPEED = [1100000, 3420000, 4000000, 3650000, 1310000]; // 2^32 to a turn: a tenth of the turning, the wave along a strip, the sway of each colour, and one colour closing on the other
const DRIFT = 24; // how fast they all go sideways, 65536ths of a spacing a tick

function newState() {
  return {
    k: [0, 0, 0, 0], want: [0, 0, 0, 0], acc: 0, t: new Uint32Array(5), part: 0, id: 0, flip: 0, wave: new Int32Array(WAVES),
    SIDE: new Int16Array(W * H), ALONG: new Uint16Array(W * H), SWIFT: new Uint16Array(W * H), ROW: new Int32Array(2 * H), PAINT: new Uint32Array(768), CUT: new Int32Array(512),
    HALF: new Int16Array(2 * MOST * LONG + 1), AXIS: new Int16Array(2 * MOST * LONG), REC: new Uint16Array(2 * MOST * LONG), TURN: new Uint8Array(2 * MOST * LONG), NEAR: new Uint8Array(2 * MOST * LONG), SLOPE: new Int16Array(2 * MOST * LONG),
    on: new Int32Array(2 * W),
  };
}
// 0 to 32768 as t goes from 0 to 1024, gently at both ends
const ease = (t) => (t <= 0 ? 0 : t >= 1024 ? 32768 : (((t * t) >> 5) * (3072 - 2 * t)) >> 10);
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 5; i++) s.t[i] += SPEED[i];
  s.part += DRIFT;
  if (s.part >= 65536) (s.part -= 65536), (s.id = (s.id + 1) & 0xffff);
  for (let i = 0; i < WAVES; i++) if (s.wave[i] && ++s.wave[i] > LAST) (s.wave[i] = 0), (s.flip ^= 32768);
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  s.want[0] = kn(kv[0], -256, 256);
  s.want[1] = kn(kv[1], 0, 1024);
  s.want[2] = kn(kv[2], -256, 256);
  s.want[3] = kn(kv[3], -256, 256);
  if (first) {
    for (let i = 0; i < 5; i++) s.t[i] = rnd32();
    s.id = rnd32() & 0xffff;
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    // for the flower: where each LED is across the strips, in 256ths of an LED, and along them, in 16ths, once they are bent half of the way round the middle of the panel; and how fast it goes along them there, Q8
    for (let y = 0, p = 0; y < H; y++)
      for (let x = 0; x < W; x++, p++) {
        const a = Math.abs(2 * x - 63), b = Math.abs(2 * y - 127), t = Math.floor((Math.min(a, b) * 4096) / Math.max(a, b)), v = Math.floor((t * 4096) / (4096 + ((((t * t) >> 12) * 1152) >> 12))), q = a < b ? v : 6434 - v;
        const f = clip(((y < 64 ? q : 12868 - q) * 1304) >> 14, 0, 1023) * 3, w = f & 1024 ? 1024 - (f & 1023) : f & 1023, far = root((a * a + b * b) * 16384); // six petals, 1024 to half of one, and flatter the nearer the middle, so that they do not pinch
        s.SIDE[p] = (x * 256 - 8064 + far) >> 1;
        s.ALONG[p] = (y * 16 + 1016 + (((Math.min(2032, ease(w) >> 4) - 1016) * Math.min(256, Math.floor(far / 12))) >> 8)) >> 1;
        s.SWIFT[p] = (256 + Math.min(4096, Math.floor((((w * (1024 - w)) >> 8) * 3756) / (Math.max(far, 12 * 256) + 64)))) >> 1;
      }
  }
  if (input && input.btnPressed && input.btnPressed[0])
    for (let i = 0; i < WAVES; i++)
      if (!s.wave[i]) {
        s.wave[i] = 1;
        break;
      }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) (s.acc -= TICK), step(s);
}

export function draw(display, params) {
  const s = params.st, { SIDE, ALONG, SWIFT, ROW, PAINT, CUT, HALF, AXIS, REC, TURN, NEAR, SLOPE, on } = s, sl = (i) => s.t[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8, tight = clip(k1, 0, 256), loose = clip(-k1, 0, 256), apart = clip(k4, 0, 256), meet = clip(-k4, 0, 256);
  const at = Math.min(3, k2 >> 8), wide = mix(WIDE[at], WIDE[at + 1], k2 - at * 256), inv = Math.floor(268435456 / wide); // LEDs, Q8, to strips, Q12, over 2^16
  const bloom = clip(-k3, 0, 256), bend = bloom >> 1, lean = (112 * (256 - bend) + clip(k3, 0, 256) * 170) >> 8, tilt = (lean * lean) >> 8; // Q8
  // what each film looks like by how much light is in it, and what the two add where they meet; and by the light in one, how much of the other is left there, the amber by the plum and then the plum by the amber
  for (let z = 0; z < 3; z++) {
    const of = z < 2 ? FILMS[z] : MEET, deep = z < 2 ? DEEP[z] : MEET, most = Math.max(0, (z < 2 ? 256 + ((meet * 40) >> 8) : 256 - apart) - ((loose * 60) >> 8));
    for (let i = 0; i < 256; i++) {
      const v = Math.min(255, (i * most) >> 8);
      PAINT[z * 256 + i] = (((v * mix(deep[0], of[0], v)) >> 8) << 20) | (((v * mix(deep[1], of[1], v)) >> 8) << 10) | ((v * mix(deep[2], of[2], v)) >> 8); // ten bits each, so they can be added
    }
  }
  for (let i = 0; i < 256; i++) {
    const there = Math.min(256, i * 3);
    CUT[i] = 256 - (((256 - there) * meet * 212) >> 16);
    CUT[256 + i] = CUT[i] - ((there * apart) >> 8);
  }
  const veil = 48 + ((apart * 20 + meet * 20) >> 8), room = 100 + ((apart * 40 + meet * -20 + tight * 14 + loose * 110) >> 8);
  const dark = 256 - ((meet * 80) >> 8), wall = (((WALL[0] * dark) >> 8) << 20) | (((WALL[1] * dark) >> 8) << 10) | ((WALL[2] * dark) >> 8);
  const twist = k1 < 0 ? (400 * (262 + k1)) >> 8 : 400 + ((k1 * 700) >> 8); // 65536ths of a turn an LED
  const sway = 256 - ((tight * 160 + loose * 220) >> 8), neck = (((wide * 30) >> 8) * tight) >> 8, hang = (wide * 14 * (256 - Math.max((tight * 160) >> 8, loose))) >> 16, own = (wide * (256 - bend) * 50) >> 16;
  const lay = [0, 0], from = [0, 0], to = [0, 0];
  for (let z = 0; z < 2; z++) {
    const way = z ? 1 : -1;
    lay[z] = mix((MID << 12) + (s.part >> 4) + z * 2048 + ((sin(sl(4)) * way * 700) >> 14), (MID << 12) + 2048 + z * 2048, bend);
    // how far this colour has gone sideways, row by row
    let low = 1 << 20, high = -(1 << 20);
    for (let y = 0; y < H; y++) {
      const v = ((sin(y * 219 + way * sl(2 + z)) * 896) >> 14) + ((way * lean * (2 * y - 127)) >> 1);
      ROW[z * H + y] = v;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    from[z] = Math.max(0, ((((low - 8064 - bend * 42 - own) * inv) >> 16) + lay[z]) >> 12);
    to[z] = Math.min(MOST - 1, ((((high + 8064 + bend * 42 + own) * inv) >> 16) + lay[z]) >> 12);
    // how far each strip has turned all along it, how wide it looks there, where its middle is, and how much light is in it
    for (let j = from[z]; j <= to[z]; j++) {
      const h = Math.imul(((s.id + j) & 0xffff) * 2 + z + 1, 0x9e3779b1) >>> 8, r1 = h & 255, r2 = (h >> 8) & 255, r3 = h >> 16;
      const most = ((wide >> 1) * Math.min(250, room + ((r3 * 110) >> 8))) >> 8, deep = Math.min(4, Math.max(0, (j - MID) * 2 + z)), full = (bend * (190 - deep * 30)) >> 8, over = Math.floor(8388608 / most), off = ((((wide >> 1) * (r2 - 128) * 20) >> 15) * (256 - tight)) >> 8, skew = (own * (r1 - 128)) >> 7;
      const a = (Math.imul(s.t[0], (7 + ((r1 * 7) >> 8)) * (r2 > 127 ? 1 : -1)) >>> 16) + r1 * 256 + s.flip, run = ((((twist * mix(96 + r3, 100 + (r3 >> 1), tight)) >> 8) * (256 - ((bend * 130) >> 8))) >> 8) * ((j + s.id + z) & 1 ? 1 : -1);
      const angle = (n) => {
        let th = a + n * 4 * run + ((((sin(n * 1460 + r2 * 256 + sl(1)) * 8344) >> 14) * sway) >> 8);
        for (let i = 0; i < WAVES; i++) if (s.wave[i]) th += ease((s.wave[i] * 2 + n * 4 - 142 - (r1 >> 4)) * 16);
        return th;
      };
      const seen = (th) => {
        const w = OPEN[look(th)];
        return w + (((4096 - w) * full) >> 8);
      };
      const middle = (n) => off + ((sin(n * 1920 + r1 * 256 + sl(1)) * hang + (n * 4 - 64) * skew * 256) >> 14);
      for (let n = 0, p = (z * MOST + j) * LONG, u = angle(n), v = 0, wu = seen(u), wv = 0, mu = middle(n), mv = 0; n < LONG >> 2; n++, u = v, wu = wv, mu = mv) {
        v = angle(n + 1);
        wv = seen(v);
        mv = middle(n + 1);
        const slope = clip(((wv - wu) * (most >> 4)) >> 10, -1024, 1024), even = EVEN[Math.min(1024, ((slope * slope) >> 10) + (tilt >> 2))]; // Q8, LEDs out for each LED along
        for (let i = 0; i < 4; i++, p++) {
          const th = u + (((v - u) * i) >> 2), w = seen(th);
          HALF[p] = ((most * w) >> 12) - neck;
          REC[p] = Math.min(65535, (Math.floor(16777216 / w) * over) >> 12);
          AXIS[p] = mu + (((mv - mu) * i) >> 2);
          TURN[p] = (th >> 9) & 127;
          NEAR[p] = even;
          SLOPE[p] = slope;
        }
      }
    }
  }
  // how much light a film has over one LED: f is how far from the middle of the strip, Q8, o the place along it, and e how far inside the edge that is, Q16, 52000 for all of an LED
  const over = (f, o, e) => {
    const l = Math.min(255, veil + GLEAM[TURN[o] * 64 + (clip(256 + ((f * REC[o]) >> 15), 0, 511) >> 3)]);
    return e < 52000 ? (l * ((e * 79 + 4194304) >> 15)) >> 8 : l;
  };
  for (let y = 0; y < H; y++) {
    on.fill(0);
    if (bloom) {
      // on the way to the flower every LED asks which strip it is on, from the one its neighbour was on
      for (let z = 0; z < 2; z++) {
        const row = (ROW[z * H + y] * (256 - bend)) >> 8;
        let j = MID, mid = ((MID * 4096 + 2048 - lay[z]) * wide) >> 12;
        for (let x = 0; x < W; x++) {
          const q = y * W + x, m = mix(x * 256 - 8064, SIDE[q], bloom) + row, c = mix(y * 16, ALONG[q], bloom);
          while (m - mid >= wide >> 1 && j < MOST - 1) j++, (mid += wide);
          while (m - mid < -(wide >> 1) && j > 0) j--, (mid -= wide);
          const o = (z * MOST + j) * LONG + (c >> 4), f = m - mid - AXIS[o], out = HALF[o] + (((HALF[o + 1] - HALF[o]) * (c & 15)) >> 4) - (f < 0 ? -f : f);
          if (out <= -813) continue; // too far out for the softest edge
          const v = clip((SLOPE[o] * mix(256, SWIFT[q], bloom)) >> 8, -1024, 1024), e = out * EVEN[Math.min(1024, ((v * v) >> 10) + (tilt >> 2))];
          if (e > -52000) on[z * W + x] = over(f, o, e);
        }
      }
    } else {
      // otherwise every strip goes over the LEDs it covers
      for (let z = 0; z < 2; z++)
        for (let j = from[z]; j <= to[z]; j++) {
          const o = (z * MOST + j) * LONG + y, mid = (((j * 4096 + 2048 - lay[z]) * wide) >> 12) - ROW[z * H + y] + 8064 + AXIS[o], out = HALF[o] + REACH[NEAR[o]];
          for (let x = Math.max(0, (mid - out + 255) >> 8), x1 = Math.min(W - 1, (mid + out) >> 8); x <= x1; x++) {
            const f = x * 256 - mid, e = (HALF[o] - (f < 0 ? -f : f)) * NEAR[o];
            if (e > -52000) on[z * W + x] = Math.max(on[z * W + x], over(f, o, e));
          }
        }
    }
    for (let x = 0; x < W; x++) {
      const a = on[x], b = on[W + x], g = wall + PAINT[(a * CUT[b]) >> 8] + PAINT[256 + ((b * CUT[256 + a]) >> 8)] + PAINT[512 + Math.min(255, (a * b) >> 7)];
      display.setPixel(x, y, Math.min(255, g >>> 20), Math.min(255, (g >> 10) & 1023), Math.min(255, g & 1023));
    }
  }
}
