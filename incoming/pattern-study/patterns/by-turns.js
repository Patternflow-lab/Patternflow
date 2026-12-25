// ===== Patternflow pattern =====
// Title:   By Turns
// Family:  light
// Fabric:  slats
// Idea:    Strips of clear film hang side by side in front of a lit wall, in two colours, and every one is twisted along its length and turning without stopping. The light comes through them, so where one passes over another there is a third colour, and where both stand on edge the wall shows. The two colours go opposite ways, slowly, so what lies over what keeps changing.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 709
// Round:   709
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Strips=0..4, Cross=-1..1, Lamp=-1..1
//
// Knob 1: Twist. How far a strip is twisted from top to bottom. At -1 hardly at all, and they are long panels that open and close; at 0 half a turn or more; at 1 three turns, and they are strings of beads.
// Knob 2: Strips. How many there are. At 0 one wide one of each colour; at 2 three or four in all; at 4 nine.
// Knob 3: Cross. How the two colours lie. At 0 side by side; at 1 one leans left and the other right, and they make a lattice; at -1 both are bent into arches, one over the other.
// Knob 4: Lamp. Where the light is. At 0 the whole wall is lit; at 1 there is one lamp close behind, and it goes about; at -1 it is in front, there is no wall, and the films shine as they turn.
// Buttons: K1 tap sends half a turn up every strip.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 14, MID = 7; // strips of one colour there are tables for, and the one at the middle of the panel
const PRE = 16, LONG = 160; // how far above the panel a strip's table begins, and how long it is, in LEDs
const WIDE = [23552, 15360, 10752, 6656, 4096]; // from one strip to the next of its colour at the five whole settings of K2, in 256ths of an LED
const NEAR = 0xfaece8, FAR = 0x8c96d2; // the wall, at the lamp and far from it
const LETS = [[64292, 64997, 65213], [64933, 63764, 64603]]; // what a film lets through of red, green and blue at each step thicker, 65536ths
const SHINE = [[55, 127, 167], [118, 33, 79]]; // the same films with the light on them
const WAVES = 3, LAST = 150; // half turns on the way at once, and the ticks one takes to leave the panel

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
const root = (n) => Math.floor(Math.sqrt(n));
// the light on the wall by the square of how far the lamp is, how much of it is left when the lamp is close, what each film lets through by how thick it is, and how it shines
const WALL = new Uint32Array(256), POOL = new Int32Array(256), FILM = [new Uint32Array(256), new Uint32Array(256)], GLOW = [new Uint32Array(256), new Uint32Array(256)];
for (let i = 0, a = 65535, b = 65535; i < 256; i++) {
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + mix((FAR >> s) & 255, (NEAR >> s) & 255, a >> 8);
  WALL[i] = c;
  POOL[i] = b >> 8;
  a = Math.floor((a * 64051) / 65536);
  b = Math.floor((b * 61300) / 65536);
}
for (let z = 0; z < 2; z++) {
  const l = [65535, 65535, 65535];
  for (let i = 0; i < 256; i++) {
    FILM[z][i] = (l[0] >> 8) * 65536 + (l[1] >> 8) * 256 + (l[2] >> 8);
    for (let c = 0; c < 3; c++) l[c] = Math.floor((l[c] * LETS[z][c]) / 65536);
    GLOW[z][i] = ((i * SHINE[z][0]) >> 8) * 65536 + ((i * SHINE[z][1]) >> 8) * 256 + ((i * SHINE[z][2]) >> 8);
  }
}
const OPEN = new Int32Array(513), EVEN = new Int32Array(33); // how wide a strip looks by the cosine of its turn, never quite a line; and how much nearer an edge is than it is along the row, by its slope
for (let i = 0; i <= 512; i++) OPEN[i] = root(i * i * 62 + 503316);
for (let i = 0; i <= 32; i++) EVEN[i] = Math.min(255, Math.floor(2048 / root(64 + i * i)));
// how a strip catches the light in front, by how far it has turned (128 steps) and the place across it (64)
const GLINT = new Uint8Array(128 * 64);
for (let a = 0; a < 128; a++)
  for (let q = 0; q < 64; q++) {
    const c = Math.max(0, sin(a * 512 + 10125 + (q * 2 - 63) * 182)), w = (c * c) >> 14;
    GLINT[a * 64 + q] = Math.min(255, (((w * w) >> 14) * w) >> 20);
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const SPEED = [1720000, 3420000, 4000000, 3650000, 2620000, 3530000, 1310000, 5200000]; // 2^32 to a turn: a tenth of the turning, the wave along a strip, the sway of each colour, the lamp across and down, and one colour closing on the other
const DRIFT = 14; // how fast they all go sideways, 65536ths of a spacing a tick

function newState() {
  return {
    k: [0, 0, 0, 0], want: [0, 0, 0, 0], acc: 0, t: new Uint32Array(8), part: 0, id: 0, flip: 0, wave: new Int32Array(WAVES),
    R: new Uint16Array(W * H), ARC: new Uint8Array(W * H), ROW: new Int32Array(2 * H), AX: new Int32Array(W), LIT: new Uint32Array(256), 
    HALF: new Uint16Array(2 * MOST * LONG), AXIS: new Int16Array(2 * MOST * LONG), REC: new Uint16Array(2 * MOST * LONG), TURN: new Uint8Array(2 * MOST * LONG), THICK: new Uint8Array(2 * MOST * LONG), EDGE: new Uint8Array(2 * MOST * LONG),
  };
}
// 0 to 32768 as t goes from 0 to 1024, gently at both ends
const ease = (t) => (t <= 0 ? 0 : t >= 1024 ? 32768 : (((t * t) >> 5) * (3072 - 2 * t)) >> 10);
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 8; i++) s.t[i] += SPEED[i];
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
    for (let i = 0; i < 8; i++) s.t[i] = rnd32();
    s.id = rnd32() & 0xffff;
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    // for the arches: how far each LED is from a point under the panel, in 256ths of an LED, and how far round it, as a place along a strip
    for (let y = 0, p = 0; y < H; y++)
      for (let x = 0; x < W; x++, p++) {
        const a = 2 * x - 63, b = 344 - 2 * y;
        s.R[p] = root((a * a + b * b) * 16384);
        s.ARC[p] = PRE + 64 + Math.floor((100 * 256 * a * b) / (256 * b * b + 72 * a * a));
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
  const s = params.st, { R, ARC, ROW, AX, LIT, HALF, AXIS, REC, TURN, THICK, EDGE } = s, sl = (i) => s.t[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  const at = Math.min(3, k2 >> 8), wide = mix(WIDE[at], WIDE[at + 1], k2 - at * 256), inv = Math.floor(268435456 / wide); // LEDs, Q8, to strips, Q12, over 2^16
  const lean = k3 > 0 ? (k3 * 169) >> 8 : 0, arch = k3 < 0 ? -k3 : 0, tilt = (lean * lean) >> 8; // Q8
  const back = clip(256 + k4, 0, 256), front = clip(-k4, 0, 256), dye = 256 + (clip(k4, 0, 256) * -120 >> 8), glint = 15 + ((front * 200) >> 8), sheen = (front * 40) >> 8;
  for (let i = 0; i < 256; i++) {
    const c = WALL[i], m = back;
    LIT[i] = (((c >> 16) * m) >> 8) * 65536 + ((((c >> 8) & 255) * m) >> 8) * 256 + (((c & 255) * m) >> 8);
  }
  const twist = k1 < 0 ? (334 * (264 + k1)) >> 8 : 334 + ((k1 * 1000) >> 8), s0 = arch ? 0 : PRE, s1 = arch ? LONG : PRE + H; // 65536ths of a turn an LED
  const lay = [0, 1].map((z) => (MID << 12) + (s.part >> 4) + z * 2048 + ((sin(sl(6)) * (z ? 700 : -700)) >> 14));
  const coil = (clip(k1, 0, 256) * wide * 42) >> 16, weave = (clip(k1, 0, 256) * wide * 80) >> 16, slim = 256 - ((clip(k1, 0, 256) * 100) >> 8);
  for (let z = 0; z < 2; z++) {
    // how far this colour has gone sideways, row by row
    let low = 1 << 20, high = -(1 << 20);
    for (let y = 0; y < H; y++) {
      const v = ((sin(y * 1536 + sl(7)) * (z ? weave : -weave)) >> 14) + ((sin(y * 219 + (z ? 1 : -1) * sl(2 + z)) * 896) >> 14) + (((z ? 1 : -1) * lean * (2 * y - 127)) >> 1);
      ROW[z * H + y] = v;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    const j0 = Math.max(0, (((low - 8064 - ((arch * 42) >> 0)) * inv) >> 28) + (lay[z] >> 12) - 1), j1 = Math.min(MOST - 1, (((high + 8064 + ((arch * 42) >> 0)) * inv) >> 28) + (lay[z] >> 12) + 1);
    // how far each strip has turned all along it, how wide it looks there, and how thick the film is to the eye
    for (let j = j0; j <= j1; j++) {
      const own = z * MOST + j, h = Math.imul(((s.id + j) & 0xffff) * 2 + z + 1, 0x9e3779b1) >>> 8, r1 = h & 255, r2 = (h >> 8) & 255, r3 = h >> 16;
      const a = (Math.imul(s.t[0], (7 + ((r1 * 7) >> 8)) * (r2 > 127 ? 1 : -1)) >>> 16) + r1 * 256 + s.flip, run = ((twist * (150 + r3)) >> 8) * ((j + s.id + z) & 1 ? 1 : -1), most = ((((wide >> 1) * (133 + ((r3 * 82) >> 8))) >> 8) * slim) >> 8, off = (((wide >> 1) * (r2 - 128) * 38) >> 15) * (256 - clip(k1, 0, 256)) >> 8;
      const angle = (n) => {
        let th = a + n * 4 * run + ((sin(n * 1460 + r2 * 256 + sl(1)) * 8344) >> 14);
        for (let i = 0; i < WAVES; i++) if (s.wave[i]) th += ease((s.wave[i] * 2 + n * 4 - 158 - (r1 >> 4)) * 16);
        return th;
      };
      const look = (th) => {
        const c = sin(th + 16384);
        return OPEN[(c < 0 ? -c : c) >> 5];
      };
      for (let n = s0 >> 2, p = own * LONG + s0, u = angle(n), v = 0, wu = look(u), wv = 0; n < s1 >> 2; n++, u = v, wu = wv) {
        v = angle(n + 1);
        wv = look(v);
        const slope = clip(((wv - wu) * (most >> 4)) >> 10, -1024, 1024), bend = (((sin(v) - sin(u)) * coil) >> 16) + (((sin((n * 4 - PRE + 4) * 1536 + sl(7)) - sin((n * 4 - PRE) * 1536 + sl(7))) * (z ? weave : -weave)) >> 16), edge = EVEN[Math.min(32, root(((slope * slope + bend * bend) >> 10) + (tilt >> 2)))]; // Q8, LEDs out for each LED along
        for (let i = 0; i < 4; i++, p++) {
          const th = u + (((v - u) * i) >> 2), o = look(th), half = (most * o) >> 12, d = 4096 - o;
          HALF[p] = half;
          AXIS[p] = off + ((sin(th) * coil) >> 14);
          REC[p] = Math.floor(8388608 / Math.max(half, 129));
          TURN[p] = (th >> 9) & 127;
          THICK[p] = 84 + ((((d * d) >> 12) * 122) >> 12);
          EDGE[p] = edge;
        }
      }
    }
  }
  const lx = 64 + ((sin(sl(4)) * 54) >> 14), ly = 128 + ((sin(sl(5)) * 115) >> 14); // the lamp, half LEDs
  for (let x = 0; x < W; x++) AX[x] = (2 * x + 1 - lx) * (2 * x + 1 - lx) * 19;
  for (let y = 0, p = 0; y < H; y++) {
    const ay = (2 * y + 1 - ly) * (2 * y + 1 - ly) * 13;
    for (let x = 0; x < W; x++, p++) {
      const g = LIT[Math.min(255, (AX[x] + ay) >> 10)], straight = x * 256 - 8064, along = arch ? mix(PRE + y, ARC[p], arch) : PRE + y;
      let r = g >>> 16, gr = (g >> 8) & 255, b = g & 255, lr = 0, lg = 0, lb = 0;
      for (let z = 0; z < 2; z++) {
        const v = arch ? mix(straight + ROW[z * H + y], R[p] - 27648, arch) : straight + ROW[z * H + y];
        const u = ((v * inv) >> 16) + lay[z], o = (z * MOST + clip(u >> 12, 0, MOST - 1)) * LONG + along;
        const f = ((((u & 4095) - 2048) * wide) >> 12) - AXIS[o], fa = f < 0 ? -f : f, e = (HALF[o] - fa) * EDGE[o]; // LEDs inside the edge, Q16
        if (e <= -52000) continue;
        const on = clip((e >> 9) + 100, 0, 200) , q = Math.min(256, (fa * REC[o]) >> 15), qq = (q * q) >> 8;
        const film = FILM[z][Math.min(255, (((THICK[o] + ((qq * 48) >> 8)) * dye) >> 8) * on / 200 | 0)];
        r = (r * (film >>> 16)) >> 8, gr = (gr * ((film >> 8) & 255)) >> 8, b = (b * (film & 255)) >> 8;
        const w = GLOW[z][Math.min(255, (((GLINT[TURN[o] * 64 + ((f < 0 ? 256 - q : 255 + q) >> 3)] * glint) >> 8) + (((((280 - THICK[o]) * (256 - ((qq * 150) >> 8))) >> 8) * sheen) >> 7)) * on / 200 | 0)];
        lr += w >>> 16, lg += (w >> 8) & 255, lb += w & 255;
      }
      display.setPixel(x, y, Math.min(255, r + lr), Math.min(255, gr + lg), Math.min(255, b + lb));
    }
  }
}
