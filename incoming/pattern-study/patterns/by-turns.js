// ===== Patternflow pattern =====
// Title:   By Turns
// Family:  light
// Fabric:  slats
// Idea:    Satin slats hang side by side, each twisted along its length and turning without stopping. Where one stands on edge the light behind it comes through, so the gaps are almonds that climb the slats and close, and a pale shine runs over the cloth between them. The lamp behind goes slowly from place to place.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 709
// Round:   709
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Slats=0..4, Hang=-1..1, Lamp=-1..1
//
// Knob 1: Twist. How far a slat is twisted from top to bottom. At -1 hardly at all, and they are long blades that open and close; at 0 about one turn; at 1 two and a half, and the gaps draw together into a net of small almonds.
// Knob 2: Slats. How many there are. At 0 two wide ones; at 2 four or five; at 4 ten.
// Knob 3: Hang. How they hang. At -1 each is bent to a point halfway down, a row of arrowheads; at 0 they are upright; at 1 they are bent round into hoops, one inside the other.
// Knob 4: Lamp. Where the light is. At -1 it is all in front, there is nothing behind the slats and they shine as they turn; at 1 it is all behind them, and they are black.
// Buttons: K1 tap sends half a turn more up every slat, one after another.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 28, MID = 14; // slats there are tables for, and the one at the middle of the panel
const PRE = 24, LONG = 176; // how far above the panel a slat's table begins, and how long it is, in LEDs
const WIDE = [9216, 6656, 4864, 3072, 1792]; // from one slat to the next at the five whole settings of K2, in 256ths of an LED
const WALL = [0x120610, 0x481a30, 0x944450, 0xcc8070, 0xf2ccac]; // the light behind, from far from the lamp to right at it
const FACE = [0x04060c, 0x16223e, 0x40588a, 0xb0c4de]; // a slat, from the dark side to the lit one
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
const ramp = (cs, i) => {
  const p = Math.floor((i * (cs.length - 1) * 256) / 255), k = Math.min(cs.length - 2, p >> 8), f = p - k * 256;
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + mix((cs[k] >> s) & 255, (cs[k + 1] >> s) & 255, f);
  return c;
};
// the light on the wall by the square of how far the lamp is, and the slats' colours by how much light they get
const WALLS = new Uint32Array(256), FACES = new Uint32Array(256), REC = new Int32Array(280);
for (let i = 0; i < 256; i++) WALLS[i] = ramp(WALL, clip(255 - ((root(i * 256 + 160) * 250) >> 8), 0, 255)), FACES[i] = ramp(FACE, i);
for (let i = 0; i < 280; i++) REC[i] = Math.floor(65536 / (i * 8 + 4));
// how a slat is lit from in front, by how far it has turned (128 steps) and the place across it (64), and how much of the light behind creeps round its edge
const GLINT = new Uint8Array(128 * 64), RIM = new Uint8Array(128 * 64);
for (let a = 0; a < 128; a++)
  for (let q = 0; q < 64; q++) {
    const u = q * 2 - 63, c = sin(a * 512 + 8038 - u * 92), m = c < 0 ? (-c * 160) >> 8 : c, w = (m * m) >> 14; // between the square and the cube of a cosine
    GLINT[a * 64 + q] = Math.min(255, (w * (4096 + ((m * 3) >> 2))) >> 20);
    const s = sin(a * 512), e = (u * u * 66) >> 10; // 0 to 256
    RIM[a * 64 + q] = Math.min(255, (((e * e) >> 8) * (s < 0 ? -s : s)) >> 14);
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const SPEED = [10200000, 1940000, 1480000, 2390000, 2620000, 2160000, 1480000, 1210000]; // 2^32 to a turn: the turning, how far one slat runs ahead of the next, how the twist differs, the sway, the wave along a slat, the lamp across and down, and which slats are wide
const DRIFT = 33; // how fast they go sideways, 65536ths of a slat a tick

function newState() {
  return {
    k: [0, 0, 0, 0], want: [0, 0, 0, 0], acc: 0, t: new Uint32Array(8), part: 0, id: 0, wave: new Int32Array(WAVES),
    R: new Uint16Array(W * H), ROW: new Int32Array(H), AX: new Int32Array(W), LIT: new Uint32Array(256), OPEN: new Int16Array(MOST * LONG), OVER: new Int16Array(MOST * LONG), TURN: new Uint8Array(MOST * LONG), DEEP: new Int16Array(MOST * LONG),
  };
}
// 0 to 32768 as t goes from 0 to 1024, gently at both ends
const ease = (t) => (t <= 0 ? 0 : t >= 1024 ? 32768 : (((t * t) >> 5) * (3072 - 2 * t)) >> 10);
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 8; i++) s.t[i] += SPEED[i];
  s.part += DRIFT;
  if (s.part >= 65536) (s.part -= 65536), (s.id = (s.id + 1) | 0);
  for (let i = 0; i < WAVES; i++) if (s.wave[i] && ++s.wave[i] > LAST) (s.wave[i] = 0), (s.t[0] += 0x80000000);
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
    for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) s.R[p] = root((2 * x - 63) * (2 * x - 63) * 16384 + (2 * y - 121) * (2 * y - 121) * 10486); // from the middle of the hoops, which stand a little taller than wide, in 256ths of an LED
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
  const s = params.st, { R, ROW, AX, LIT, OPEN, OVER, TURN, DEEP } = s, sl = (i) => s.t[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  const at = Math.min(3, k2 >> 8), wide = mix(WIDE[at], WIDE[at + 1], k2 - at * 256), hoop = clip(k3, 0, 256), point = clip(-k3, 0, 256);
  const inv = Math.floor(268435456 / wide), lay = (MID << 12) + (s.part >> 4), odd = sl(7) - (s.part >> 2) * 2; // LEDs, Q8, to slats, Q12, over 2^16
  const back = clip(256 + k4, 0, 256), front = clip(240 - ((k4 * 240) >> 8), 0, 256), even = k4 < 0 ? 17 - ((k4 * 55) >> 8) : (17 * (256 - k4)) >> 8;
  for (let i = 0; i < 256; i++) {
    const c = WALLS[i];
    LIT[i] = (((c >> 16) * back) >> 8) * 65536 + ((((c >> 8) & 255) * back) >> 8) * 256 + (((c & 255) * back) >> 8);
  }
  // how far the slats have gone sideways, row by row
  let low = 1 << 20, high = -(1 << 20);
  for (let y = 0; y < H; y++) {
    const far = y < 60 ? 121 - 2 * y : 2 * y - 121; // half LEDs from the point
    ROW[y] = ((sin(y * 250 + sl(3)) * 1280) >> 14) + (((far * 102 - 5120) * point) >> 8);
    if (ROW[y] < low) low = ROW[y];
    if (ROW[y] > high) high = ROW[y];
  }
  const j0 = Math.max(0, (((low - mix(8064, 0, hoop)) * inv) >> 28) + (lay >> 12) - 2), j1 = Math.min(MOST - 1, (((high + mix(8064, 16200, hoop)) * inv) >> 28) + (lay >> 12) + 3);
  // how far each slat has turned all along it: how wide it looks is the cosine of that, and how far its edges stand out the sine
  const twist = k1 < 0 ? (300 * (256 + k1)) >> 8 : 300 + ((k1 * 900) >> 8), s0 = hoop ? 0 : PRE, s1 = hoop ? LONG : PRE + H; // 65536ths of a turn an LED
  for (let j = j0; j <= j1; j++) {
    const id = (s.id - j) | 0, own = id * 17733 - sl(4);
    const a = sl(0) + ((id * 9000) & 65535) + ((sin((id * 24387 + sl(1)) & 65535) * 12000) >> 14), run = twist * 64 + ((sin((id * 25032 + sl(2)) & 65535) * twist * 24) >> 14);
    const angle = (n) => {
      let th = a + ((n * run) >> 4) + ((sin((own + n * 876) & 65535) * 9000) >> 14);
      for (let i = 0; i < WAVES; i++) if (s.wave[i]) th += ease((s.wave[i] * 2 + n * 4 - 166 - ((id * 7) & 15)) * 16);
      return th;
    };
    for (let n = s0 >> 2, p = j * LONG + s0, u = angle(n), v = 0; n < s1 >> 2; n++, u = v) {
      v = angle(n + 1);
      for (let i = 0; i < 4; i++, p++) {
        const th = u + (((v - u) * i) >> 2), c = sin(th + 16384), open = (((c < 0 ? -c : c) * 200) >> 11) + 420; // Q11: it is a little hollow, so it is never quite a line
        OPEN[p] = open;
        OVER[p] = (REC[open >> 3] * clip(c >> 4, -256, 256)) >> 8; // one side goes over into the other while it is narrow
        TURN[p] = (th >> 9) & 127;
        DEEP[p] = sin(th) >> 6;
      }
    }
  }
  const lx = 64 + ((sin(sl(5)) * 48) >> 14), ly = 128 + ((sin(sl(6)) * 88) >> 14); // the lamp, half LEDs
  for (let x = 0; x < W; x++) AX[x] = ((2 * x + 1 - lx) * (2 * x + 1 - lx) * 689) >> 8;
  const face = (o, q) => {
    const e = TURN[o] * 64 + clip((q >> 3) + 32, 0, 63);
    return FACES[Math.min(255, even + ((GLINT[e] * front) >> 8))] + RIM[e] * 16777216;
  };
  for (let y = 0, p = 0; y < H; y++) {
    const ay = ((2 * y + 1 - ly) * (2 * y + 1 - ly) * 495) >> 8, from = ROW[y];
    for (let x = 0; x < W; x++, p++) {
      const straight = x * 256 - 8064, v = (hoop ? mix(straight, R[p], hoop) : straight) + from;
      let u = ((v * inv) >> 16) + lay;
      u += (SIN[((u * 6 + odd) >> 6) & 1023] * 820) >> 14; // some of them are wider than others
      const j = clip(u >> 12, 1, MOST - 2), f = (u & 4095) - 2048, along = PRE + y + (hoop ? ((2 * x - 63) * hoop * 77) >> 16 : 0);
      // the slat here and the one it meets on this side, and which of the two is in front
      let o = j * LONG + along, n = o + (f < 0 ? -LONG : LONG), fo = f, fn = f < 0 ? f + 4096 : f - 4096;
      let qo = clip((fo * OVER[o]) >> 8, -300, 300), qn = clip((fn * OVER[n]) >> 8, -300, 300), zo = qo * DEEP[o], zn = qn * DEEP[n];
      if (zn > zo) {
        let t = o; o = n; n = t;
        t = fo; fo = fn; fn = t;
        t = qo; qo = qn; qn = t;
      }
      const dof = ((OPEN[o] - (fo < 0 ? -fo : fo)) * wide) >> 12, dn = ((OPEN[n] - (fn < 0 ? -fn : fn)) * wide) >> 12; // LEDs inside each one's edge, Q8
      const on = clip(((dof * 171) >> 8) + 128, 0, 256), under = clip(((dn * 171) >> 8) + 128, 0, 256);
      const g = LIT[Math.min(255, (AX[x] + ay) >> 6)];
      let r = 0, gr = 0, b = 0;
      if (on < 256) {
        const glow = under < 256 ? clip(90 - ((dof > dn ? dof : dn) >> 2), 60, 256) : 0;
        r = ((g >>> 16) * glow) >> 8, gr = (((g >> 8) & 255) * glow) >> 8, b = ((g & 255) * glow) >> 8;
        if (under) {
          const c = face(n, qn), m = ((c >>> 24) * 150) >> 8, dim = clip(110 - (dof >> 2), 110, 256); // in the shadow of the one in front
          r = mix(r, (Math.min(255, ((c >> 16) & 255) + (((g >>> 16) * m) >> 8)) * dim) >> 8, under);
          gr = mix(gr, (Math.min(255, ((c >> 8) & 255) + ((((g >> 8) & 255) * m) >> 8)) * dim) >> 8, under);
          b = mix(b, (Math.min(255, (c & 255) + (((g & 255) * m) >> 8)) * dim) >> 8, under);
        }
      }
      if (on) {
        const c = face(o, qo), m = ((c >>> 24) * 150) >> 8;
        r = mix(r, Math.min(255, ((c >> 16) & 255) + (((g >>> 16) * m) >> 8)), on);
        gr = mix(gr, Math.min(255, ((c >> 8) & 255) + ((((g >> 8) & 255) * m) >> 8)), on);
        b = mix(b, Math.min(255, (c & 255) + (((g & 255) * m) >> 8)), on);
      }
      display.setPixel(x, y, r, gr, b);
    }
  }
}
