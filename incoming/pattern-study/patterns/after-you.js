// ===== Patternflow pattern =====
// Title:   After You
// Family:  light
// Fabric:  sheets
// Idea:    Sheets of silk come up from below one after another, each in front of the last, and each throws a soft shadow on the one behind it. One lamp shines on them from the side, so a fold that turns to it is sea green, and one that turns away goes through violet to orchid. The lamp goes slowly over from one side to the other, and the light moves across every fold.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 708
// Round:   708
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Sheets=0..4, Heart=-1..1, Cloth=-1..1
//
// Knob 1: Reach. How an edge runs. At -1 it is one long curve, and the sheets lie across each other like big smooth hills; at 0 it rolls; at 1 it stands up in pointed petals, each with a lit side and a dark one.
// Knob 2: Sheets. How many there are. At 0 four or five large ones; at 2 about nine; at 4 about twenty.
// Knob 3: Heart. Where they come from. At -1 it is the middle of the panel, and they open round it like a rose; at 0 it is under the foot; from there it goes round to the left, and at 1 they hang upright like a curtain and pass from left to right.
// Knob 4: Cloth. How the light meets it. At -1 it only finds a thread along each edge; at 0 it lies on the whole sheet, down to the shadow; at 1 the edges are dark, and the light comes up from between them.
// Buttons: K1 tap lets several sheets up at once; they rush past brighter than before and then slow down.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 30, BINS = 128; // sheets on the panel at once, and places their edges are worked out at all round the heart. While it is off the panel half as many will do.
const GAP = [2176, 1680, 1216, 800, 544]; // from one sheet to the next at the five whole settings of K2, in 64ths of an LED
const RISE = 1600; // how fast they come up, 270 to an LED a second
const HEART = [0, 10, 24, 40, 58, 76, 95, 115, 136]; // how far under the middle of the panel they come from, in LEDs, over the lower half of K3
const FAR = [0x000000, 0x0a1812, 0x184a38, 0x388a68, 0x74c89c, 0xd0f2d8];
const MID = [0x000000, 0x130e20, 0x342850, 0x5e4888, 0xa288c4, 0xe6daf2];
const NEAR = [0x000000, 0x200e1e, 0x5c2652, 0xa85298, 0xdc94cc, 0xf6daf0];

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
// the base-2 logarithm of 1 to 2, Q12, in 256 steps, by squaring
const LOG = new Int32Array(257);
for (let i = 0; i < 257; i++) {
  let v = 256 + i, l = 0; // Q8, doubled until it passes 2
  v *= 64; // Q14
  for (let b = 2048; b; b >>= 1) {
    v = Math.floor((v * v) / 16384);
    if (v >= 32768) v >>= 1, l += b;
  }
  LOG[i] = i === 256 ? 4096 : l;
}
const lg = (n) => {
  const k = 31 - Math.clz32(n), m = k >= 16 ? n >>> (k - 16) : n << (16 - k), i = (m >> 8) & 255;
  return k * 4096 + LOG[i] + (((LOG[i + 1] - LOG[i]) * (m & 255)) >> 8);
};
// the angle whose tangent is i/256, in 65536ths of a turn
const ATAN = new Int32Array(257);
for (let i = 0; i < 257; i++) ATAN[i] = (i * (2097152 + 2847 * (256 - i))) >> 16;
// which way (x, y) lies, in 65536ths of a turn from straight up, to the right
const way = (x, y) => {
  const a = x < 0 ? -x : x, b = y < 0 ? -y : y, big = a > b ? a : b;
  if (!big) return 0;
  const q = Math.floor(((a > b ? b : a) * 65536) / big), i = q >> 8, t = i > 255 ? ATAN[256] : ATAN[i] + (((ATAN[i + 1] - ATAN[i]) * (q & 255)) >> 8);
  const o = a > b ? 16384 - t : t, u = y < 0 ? 32768 - o : o;
  return x < 0 ? -u : u;
};
const PET = new Int32Array(257); // one petal from valley to valley, Q14, -1 to 1
for (let i = 0; i <= 256; i++) {
  const v = i < 128 ? i * 2 : 512 - i * 2; // 0 at the valley, 256 at the tip
  PET[i] = (((v * (512 - v)) >> 8) * 5 + v * 3) * 16 - 16384; // round, with a little point
}
const EASE = new Int32Array(256); // one over the length of (1, i/64), Q8
for (let i = 0; i < 256; i++) EASE[i] = Math.floor(65536 / root((4096 + i * i) * 16));
const SHADES = 32, DEEP = 256, BODY = 1024;
const DYE = new Uint32Array(SHADES * DEEP);
for (let h = 0; h < SHADES; h++)
  for (let v = 0; v < DEEP; v++) {
    const p = v * 5 - Math.floor((v * v) / 102), n = p >> 7, f = p & 127;
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const at = (n) => (h < 16 ? mix((FAR[n] >> s) & 255, (MID[n] >> s) & 255, h * 16) : mix((MID[n] >> s) & 255, (NEAR[n] >> s) & 255, h * 17 - 271)), a = at(n), b = at(n + 1);
      c = c * 256 + a + (((b - a) * f) >> 7);
    }
    if (((c >> 16) | ((c >> 8) & 255) | (c & 255)) > 7) DYE[h * DEEP + v] = c; // what is darker is left out
  }

// so much of one colour, in 256ths, and so much of another
const shade = (a, m, b, n) => ((((a >> 16) * m + (b >> 16) * n) >> 8) << 16) | (((((a >> 8) & 255) * m + ((b >> 8) & 255) * n) >> 8) << 8) | (((a & 255) * m + (b & 255) * n) >> 8);

const rnd32 = () => Math.floor(Math.random() * 4294967296);
// what is a sheet's own, from its number
const own = (id, n) => {
  let r = (Math.imul(id, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  r = Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) >>> 0;
  r = Math.imul(r ^ (r >>> 13), 0x297a2d39) >>> 0;
  return (r ^ (r >>> 16)) & 65535;
};

function newState() {
  return {
    k: [0, 0, 0, 0], want: [0, 0, 0, 0], acc: 0, t: new Uint32Array(4), part: 0, id: 0, rush: 0, seen: 999,
    X: new Uint16Array(W * H), Y: new Int16Array(W * H), half: 32768, places: BINS, deep: 0, size: 0, low: 0, high: 0, // where each LED lies: along the edges and up from the heart
    T: new Int16Array((MOST + 1) * (BINS + 1)).fill(-20000, 0, BINS + 1), RAW: new Int16Array(BINS + 1), LX: new Int16Array(BINS + 1), LY: new Int16Array(BINS + 1), G: new Uint16Array((MOST + 1) * (BINS + 1)), HUE: new Uint8Array((MOST + 1) * (BINS + 1)), LOC: new Int32Array(512), LI: new Int32Array(257), SH: new Int32Array(257), OFF: new Int32Array(MOST + 1),
  };
}
const TURN = [2300000, 2900000, 1300000, 340000]; // the slow angles, 2^32 to a turn: the two waves on an edge, the sway of the petals, and the light, which goes over from left to right and back in three and a half minutes
const gapOf = (k2) => {
  const at = Math.min(3, k2 >> 8);
  return mix(GAP[at], GAP[at + 1], k2 - at * 256);
};
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 4; i++) s.t[i] += TURN[i];
  s.rush -= s.rush >> 6;
  s.part += Math.floor((RISE * (256 + (s.rush >> 4)) * 4) / gapOf(s.k[1] >> 8)) >> 2;
  if (s.part >= 65536) s.part -= 65536, s.id = (s.id + 1) | 0;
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
    for (let i = 0; i < 3; i++) s.t[i] = rnd32();
    s.t[3] = 1 << 30; // it opens with the light at the left
    s.id = rnd32() & 0xffff;
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.rush = 32768;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// Where every LED lies: along an edge, and up from the middle of the panel. Only worked out again when K3 moves. Under the
// middle of K3 the heart comes up from below the panel to the middle of it, and over it goes round to the left.
function chart(s, k3) {
  const { X, Y, LOC } = s, i = (k3 + 256) >> 5, side = clip(k3, 0, 256), co = sin(16384 - side * 64), si = sin(side * 64);
  const deep = k3 < 0 ? HEART[i] * 16 + (((HEART[i + 1] - HEART[i]) * (k3 + 256 - i * 32)) >> 1) : HEART[8] * 16 + side * 4, S = root(541696 + (deep < 2176 ? Math.floor((deep * deep) / 2176) * deep : deep * deep)), far = root(30 * 30 * 256 + deep * deep), ref = lg(far * far), per = (S * 355) >> 8; // Q4 LED; Q12; and 64ths of an LED to one of the logarithm
  const half = deep > 1056 ? (way(24 + ((504 * co + 1016 * si) >> 14), deep - ((1016 * co + 504 * si) >> 14) - 24) + 95) & ~31 : 32768, places = deep > 1056 ? BINS >> 1 : BINS, bins = Math.floor((places * 65536) / (2 * half));
  let low = 16000, high = -16000;
  for (let y = 0, p = 0; y < H; y++) {
    const v = 1016 - y * 16;
    for (let x = 0; x < W; x++, p++) {
      const u = x * 16 - 504, dx = (u * co - v * si) >> 14, dy = deep + ((v * co + u * si) >> 14), l = lg(dx * dx + dy * dy + 40) - ref;
      Y[p] = clip((l * per) >> 12, -16000, 16000);
      if (Y[p] < low) low = Y[p];
      if (Y[p] > high) high = Y[p];
      X[p] = clip(((way(dx, dy) + half) * bins) >> 8, 0, places * 256 - 1);
    }
  }
  s.half = half, s.deep = deep, s.size = S, s.places = places, s.low = low, s.high = high;
  // how large an LED of height is on the panel there, Q8, by height in steps of one LED. The height is a logarithm, so this is its power.
  const more = 65536 + Math.floor(1048576 / S), less = 65536 - Math.floor(1048576 / S), one = Math.floor((far * 4096) / S); // Q16, Q16, Q12
  for (let j = 0, v = one, w = one; j < 255; j++) {
    LOC[256 + j] = clip(v >> 4, 4, 1024), LOC[256 - j] = clip(w >> 4, 4, 1024);
    v = Math.min(16384, (v * (more >> 1)) >>> 15), w = (w * (less >> 1)) >>> 15;
  }
}

export function draw(display, params) {
  const s = params.st, { X, Y, T, RAW, LX, LY, G, HUE, LOC, LI, SH, OFF } = s, sl = (i) => s.t[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  if (k3 !== s.seen) chart(s, k3), (s.seen = k3);
  const gap = gapOf(k2), gapLed = gap >> 6, deep = s.deep, half = s.half, places = s.places, arc = Math.floor((2 * half) / places);
  // how many waves an edge has in a turn round the heart, Q8. Whole numbers while the heart is on the panel.
  const wide = Math.max(1024, deep), m0 = wide >> 2, m1 = (wide * 3) >> 2, m2 = (wide * 5) >> 2, mp = (wide * 7) >> 2;
  const flat = clip(-k1, 0, 256), tall = clip(k1, 0, 256);
  const roll = mix(140, 70, clip((1280 - deep) >> 2, 0, 256));
  const amp = mix(mix((gap * roll) >> 8, (gap * 8) >> 8, flat), (gap * 30) >> 8, tall), tilt = (((gap * 700) >> 8) * flat) >> 8, pet = (((gap * 210) >> 8) * tall) >> 8, stray = (gap * 60) >> 8;
  const most = ((amp * 290) >> 8) + tilt + pet + (stray >> 1) + 8;
  // the light by how far below the edge, in quarters of an LED: the same all the way down, or only a thread
  const thread = clip(-k4, 0, 256), mist = clip(((k4 - 16) * 274) >> 8, 0, 256), fill = Math.max(5, gapLed);
  for (let i = 0; i <= 256; i++) {
    const z = Math.floor((i * 256) / (4 * fill));
    const line = i < 4 ? 1000 : clip(1000 - (i - 4) * 250, 0, 1000);
    LI[i] = mix(BODY, line, thread);
    // and by how far above the edge of the sheet in front, in 256ths of the way to the next one: the shadow it throws, or the light that comes up behind it
    SH[i] = mix(mix(256 - Math.floor(60416 / (256 + ((z * z * 3) >> 8))), 256, thread), 20 + Math.floor(60416 / (256 + ((z * z * 5) >> 10))), mist);
  }
  // the first sheet that can show at the lowest place on the panel, or as low as there are sheets for: right at the heart they are smaller than an LED
  const least = Math.max(s.low, s.high + 2 * most - (MOST - 3) * gap), under = Math.floor((least - most) / gap) - 1, base = under * gap + ((s.part * gap) >> 16);
  const many = Math.min(MOST, Math.floor((s.high + most - base) / gap) + 2);
  // how high the sheets come along their edges, each no lower than the ones in front of it, so that the first to come over an LED is the one it shows
  const bright = 36 + (s.rush >> 12);
  // where the light comes from, from straight above, as each place round the heart has it. It stays at the sides for most of the time: from above, every sheet is green
  const sun = clip((sin(sl(3)) * 26) >> 4, -16384, 16384), from = -((((sun * 11000) >> 14) * (256 - (flat >> 1))) >> 8), amb = mix(20 + (flat >> 3) + (tall >> 3), 90, clip((1280 - deep) >> 2, 0, 256)), gain = 330 + (((sun < 0 ? -sun : sun) * 110) >> 14), whole = places === BINS;
  for (let b = 0; b <= places; b++) {
    const an = from - (b * arc - half);
    LX[b] = sin(an), LY[b] = sin(an + 16384);
  }
  const lean = Math.floor(16777216 / Math.max(1, Math.floor((s.size * arc) / 1304))); // a rise of one over two places, as a slope, Q24
  for (let j = 1; j <= many; j++) {
    const id = (s.id - under - j + 1) | 0, a1 = own(id, 0), a2 = own(id, 1), a3 = own(id, 2), side = (id & 1) * 32768 + ((own(id, 3) - 32768) >> 3);
    const top = base + j * gap - gap + (((own(id, 4) - 32768) * stray) >> 16), o = j * (BINS + 1);
    for (let b = 0; b <= places; b++) {
      const an = b * arc - half;
      let h = (sin(((an * m1) >> 8) + a1 + sl(0)) * 190 + sin(((an * m2) >> 8) + a2 - sl(1)) * 100) >> 8;
      h = (h * amp) >> 14;
      if (tilt) h += (sin(((an * m0) >> 8) + a3 + sl(1)) * tilt) >> 14;
      if (pet) h += (PET[((((an * mp) >> 8) + side + (sin(sl(2) + a3) >> 2)) >> 8) & 255] * pet) >> 14;
      RAW[b] = h;
      T[o + b] = Math.max(T[o + b - BINS - 1], top + h);
    }
    const lit = (clip(180 + (top >> 8), 160, 206) + (own(id, 5) >> 10)) * bright, tone = clip(128 - (top >> 5) + ((own(id, 6) - 32768) >> 9), 0, 255) * 210; // orchid near the heart, green far from it
    const room = clip(((gap * LOC[clip(top >> 6, -256, 255) + 256]) >> 9) - 64, 0, 256), hard = (gain * room) >> 8, soft = mix(230, amb, room); // a sheet only two or three LEDs wide has no sides to it
    OFF[j] = (256 - clip(((gap * LOC[clip(top >> 6, -256, 255) + 256]) >> 7) - 256, 0, 256)) >> 2; // and too little room for a shadow
    for (let b = 0; b <= places; b++) {
      // how squarely the light falls on the edge there: a rising edge faces left and a falling one right
      const rise = b === 0 ? (whole ? RAW[1] - RAW[places - 1] : (RAW[1] - RAW[0]) * 2) : b === places ? (whole ? RAW[1] - RAW[places - 1] : (RAW[places] - RAW[places - 1]) * 2) : RAW[b + 1] - RAW[b - 1];
      const t = clip((rise * lean) >> 16, -1023, 1023), c = (((LY[b] * 256 - t * LX[b]) >> 8) * EASE[(t < 0 ? -t : t) >> 2]) >> 8, w0 = clip((16384 + c) >> 7, 0, 256), w = (w0 * w0) >> 8;
      G[o + b] = Math.min(16383, (lit * (soft + ((w * hard) >> 8))) >> 8); // no more than the last of the shades
      HUE[o + b] = clip(((tone + (256 - w) * 370) >> 8) - 140, 0, 255);
    }
  }
  const fine = Math.floor(49152 / gap), dye = (j, b, f, d, m) => DYE[((HUE[j * (BINS + 1) + b] + (((HUE[j * (BINS + 1) + b + 1] - HUE[j * (BINS + 1) + b]) * f) >> 8)) >> 3) * DEEP + ((((LI[Math.min(256, d)] * (G[j * (BINS + 1) + b] + (((G[j * (BINS + 1) + b + 1] - G[j * (BINS + 1) + b]) * f) >> 8))) >> 8) * m) >> 16)];
  for (let y = 0, p = 0, j = 1; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const h = Math.max(least, Y[p]), u = X[p], b = u >> 8, f = u & 255, loc = Math.max(fine, LOC[(h >> 6) + 256]);
      const top = (n) => T[n * (BINS + 1) + b] + (((T[n * (BINS + 1) + b + 1] - T[n * (BINS + 1) + b]) * f) >> 8);
      while (j < many && top(j) <= h) j++;
      while (j > 1 && top(j - 1) > h) j--;
      const e = top(j) - h, near = e * loc;
      if (e <= 0) continue;
      let c = dye(j, b, f, near >> 12, SH[Math.min(256, ((h - top(j - 1)) >> 4) + OFF[j])]);
      if (near < 16384) {
        // an LED on an edge shows some of the sheet behind as well
        let k = j + 1, t = 0;
        while (k <= many && (t = top(k) - h) <= e) k++;
        c = shade(c, near >> 6, k <= many ? dye(k, b, f, (t * loc) >> 12, SH[OFF[k]]) : 0, 256 - (near >> 6));
      }
      if (c) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
}
