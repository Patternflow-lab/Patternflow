// ===== Patternflow pattern =====
// Title:   Circular Lay
// Family:  circular-lay
// Idea:    A plate of metal, ground round three middles, in black. The
//          scratches lie in rings, and a lamp shines on them only where they
//          lie across the way to it, so each lamp draws a bar of light through
//          every middle and not a spot. The plate is loose. Every ring of it
//          rocks a little, once in three and a half seconds, and a ring
//          farther out does so later, so the bars bend into arms that wind
//          round the three middles. Between the middles the scratches of one
//          turn into those of the next, and there the arms join. One lamp is
//          blue and the other silver, and they stand beside one another, so
//          the arms go in pairs. Twice in half a minute the rings rock flat
//          for a moment and then go round the other way, and the arms unwind
//          and wind up against what they were.
//          (The bow tie of light on the bottom of a pan that was turned on a
//          lathe. Scratches throw light only across themselves. Machinists
//          call the way they run the lay, and this one is circular. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 824, sheet 826
// Round:   826
// ===============================
// @matrix 64x128
// @knobs Wind=-1..2, Hone=0..4, Open=0..1, Merge=0.06..1
// Buttons: K2 tap turns the winding over. It sets off from the three middles in the frame it is pressed, brighter where it goes by, and the arms behind it wind the other way. It is over the panel in a second and stays so until the next. Tapped again at once it only sends a ripple out
//
// Knob 1: Wind. How much later the rim rocks than the middle. At the bottom the whole plate rocks as one and the light lies in straight wedges through each middle. It opens a third of the way up, with half a turn in each arm. Up here every arm goes round its middle more than once. The ring halfway out stays as it is while the knob is turned, and the rest winds about it
// Knob 2: Hone. How true the scratches lie. Down here they lie a little every way, and the light spreads into a deep haze that fills the plate. It opens halfway up, with arms as broad as a finger. Up here the light is drawn into wires, each as thin as one LED
// Knob 3: Open. Whether the scratches close. Down here they are rings. On the way up they open into long lines that run across the panel and only bend round the middles, so the arms come off them and lie over the panel as bands
// Knob 4: Merge. How far apart the three middles lie. Down here there are three. On the way up they come together, and at the end there is one in the middle of the panel with two arms that fill it

const W = 64, H = 128;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [65536 / 3, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const ROCK = 1233618, SWING = 155345, TURN = 59919, WALK = 73430, CLIMB = 86784; // what goes by in a 1024th of a second, 2^32 to a round: a ring rocks once in 3.4 seconds, the way it goes round comes back in 27, the lamps go round in 70, and the middles wander in 57 and 48
const LATE = 169623, LATER = 21360; // how late the rim is at the end of K1, 65536 to a round of the rocking and of the swing
const RINGS = 1024; // the rings of the plate, four to an LED
const MIDDLE = [[9, 22], [56, 66], [6, 110]], ONE = [40, 56]; // where the plate is ground round, and where K4 takes the three

const ROCKS = 6554, AWAY = 1311, APART = 3277; // how far a ring rocks, how far off the lamps stand, and how far each is from the line between them, 16384 to one
const LEAN = [16290, 13721]; // the way the scratches lie when K3 has opened them, 16384 to one. It is 1.3 of them long
const HITS = 12, HIT = 3940, FRONT = 2913, OVER = 512, GLOW = 1024, CALM = 700; // a tap: how many at once, how long one lasts, how long it takes from ring to ring, 1024 of them to a tick, how long a ring takes to turn over and how long it glows, 1024 to a second
const SKY = [[0, 0, 0], [5, 8, 51], [33, 56, 214], [26, 115, 255], [89, 199, 255]], SILVER = [[0, 0, 0], [5, 8, 23], [71, 79, 107], [214, 217, 224], [255, 255, 247]]; // the light of the two lamps, from none to all of it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0,
    seed: Math.floor(Math.random() * 4294967296) >>> 0, rock: 0, swing: 0, turn: 0, walk: 0, climb: 0,
    age: new Int32Array(HITS).fill(HIT), hard: new Int32Array(HITS), next: 0, calm: CALM, over: 0,
    far: new Uint16Array(768), lean: new Uint16Array(768), share: new Uint16Array(768), all: new Uint16Array(513), log: new Uint16Array(513), pin: new Int32Array(128),
    thin: new Uint32Array(416), bright: new Uint16Array(416), bell: new Uint16Array(512), sky: new Uint8Array(1536), silver: new Uint8Array(1536),
    ring: new Int16Array(RINGS * 4), wide: new Uint16Array(RINGS * 2), glow: new Uint16Array(RINGS), mx: new Int32Array(3), my: new Int32Array(3), ox: 0, oy: 0, lift: 0, hit: new Int32Array(HITS), glows: new Int32Array(HITS), r: new Int32Array(3), vx: new Int32Array(3), vy: new Int32Array(3),
  };
  s.rock = deal(s, 65536) * 65536, s.turn = deal(s, 65536) * 65536, s.walk = deal(s, 65536) * 65536, s.climb = deal(s, 65536) * 65536;
  s.swing = (deal(s, 9000) - 4500 + deal(s, 2) * 32768) * 65536 >>> 0;
  for (let i = 0; i < 768; i++) { // the root of a number from a quarter to one, and one over it
    s.far[i] = Math.floor(Math.sqrt((513 + 2 * i) * 2097152)), s.lean[i] = div(1073741824, s.far[i]);
  }
  for (let i = 0, e = 16777216; i < 768; i++) s.share[i] = e >> 12, e = Math.floor(e * 64857 / 65536);
  for (let i = 0, e = 16777216; i < 512; i++) s.bell[i] = e >> 12, e = Math.floor(e * 64520 / 65536);
  for (let i = 0, sum = 0; i <= 512; i++) { // what to divide by the three shares together, and how much lower the level lies for them
    s.all[i] = min(32768, div(134217728, 4096 + 16 * i)), s.log[i] = sum >> 16;
    sum += div(3221225472, 4104 + 16 * i);
  }
  for (let i = 0; i < 128; i++) s.pin[i] = min(131072, div(2097152, (2 * i + 1) * (2 * i + 1)));
  for (let i = 0; i < 416; i++) { // how far the light is spread, 32 steps to a doubling: what to divide by it, and how bright that leaves it
    const v = Math.floor(((65 + 2 * (i & 31)) * (1 << (i >> 5))) / 2);
    s.thin[i] = min(131071, div(16777216, v)), s.bright[i] = 1475 + ((2621 * min(4096, div(41607168, v + 3932))) >> 12);
  }
  for (let i = 0; i < 512; i++) for (let c = 0; c < 3; c++) {
    const a = i >> 7, f = i & 127;
    s.sky[i * 3 + c] = SKY[a][c] + (((SKY[a + 1][c] - SKY[a][c]) * f) >> 7), s.silver[i * 3 + c] = SILVER[a][c] + (((SILVER[a + 1][c] - SILVER[a][c]) * f) >> 7);
  }
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = Math.imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return (((h >>> 8) & 65535) * n) >>> 16;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
const soft = (u) => (((u * u) >> 14) * (49152 - 2 * u)) >> 14; // sets off and comes to rest gently, 16384 to one

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  s.rock = (s.rock + ROCK * t) >>> 0, s.swing = (s.swing + SWING * t) >>> 0, s.turn = (s.turn + TURN * t) >>> 0, s.walk = (s.walk + WALK * t) >>> 0, s.climb = (s.climb + CLIMB * t) >>> 0;
  // K4 brings the three middles together
  const k4 = s.k[3] >> 2, k3 = s.k[2] >> 2, k2 = s.k[1], k1 = s.k[0];
  for (let i = 0; i < 3; i++) {
    s.mx[i] = MIDDLE[i][0] * 256 + (((ONE[0] - MIDDLE[i][0]) * k4) >> 6) + ((sine((s.walk >>> 16) + i * 10430 & 65535) * 5) >> 6);
    s.my[i] = MIDDLE[i][1] * 256 + (((ONE[1] - MIDDLE[i][1]) * k4) >> 6) + ((sine((s.climb >>> 16) + i * 20861 & 65535) * 8) >> 6);
  }
  s.ox = (LEAN[0] * k3) >> 14, s.oy = (LEAN[1] * k3) >> 14, s.lift = ((3379 * k4) >> 14) + ((14643 * k3) >> 14);
  // K2 hones the scratches: how far off a scratch still takes the light, squared, 2^20 to one. It halves more than five times over
  const h = (k2 * 23183) >> 12, f = (h & 65535) >> 1, blunt = ((13421 * (32768 - ((f * 22007) >> 15) + ((((f * f) >> 15) * 5623) >> 15))) >> 12) >> (h >> 16);
  // a tap. One that comes soon after another turns the winding over as well, but it does not glow
  if (input && input.btnPressed && input.btnPressed[1]) {
    if (s.age[s.next] < HIT && s.hard[s.next] > 16383) s.over ^= 1;
    s.age[s.next] = 0, s.hard[s.next] = s.calm < CALM ? s.calm * 12 : 16384, s.calm = 0, s.next = (s.next + 1) % HITS;
  }
  s.calm = min(CALM, s.calm + t);
  let n = 0;
  for (let i = 0; i < HITS; i++) {
    if (s.age[i] >= HIT) continue;
    s.age[i] += t;
    if (s.age[i] < HIT) s.hit[n] = s.age[i], s.glows[n++] = s.hard[i];
    else if (s.hard[i] > 16383) s.over ^= 1;
  }
  // every ring rocks on its own, the farther out the later. A lamp shines where the scratches lie across the way from the ring to it
  const k = k1 >> 2, late = (k * (24576 - (k >> 1))) >> 14, lag = ((LATE >> 4) * late) >> 10, lag2 = (LATER * late) >> 14, still = 2048 - ((1229 * k3) >> 14); // K1 winds the plate about a ring halfway out, which stays as it is
  const c = cosine(s.turn >>> 16), d = sine(s.turn >>> 16);
  for (let i = 0, e = 16777216; i < RINGS; i++) {
    const off = still - (e >> 12), a = (s.rock >>> 16) - ((off * lag) >> 12), b = (s.swing >>> 16) - ((off * lag2) >> 12);
    e = Math.floor(e * 65302 / 65536);
    let o = s.over << 15, g = 256;
    for (let j = 0; j < n; j++) {
      const q = s.hit[j] - ((i * FRONT) >> 10);
      if (q <= 0) continue;
      if (s.glows[j] > 16383) o += q < OVER ? soft(q << 5) * 2 : 32768;
      else if (q < OVER) o += (soft(16384 - abs((q << 6) - 16384)) * s.glows[j]) >> 14;
      if (q >= GLOW) continue;
      const z = 16384 - ((max(0, q - 102) * 18196) >> 10), zz = (z * z) >> 14;
      g += (((((min(16384, q * 160) * ((zz * zz) >> 14)) >> 14) * s.glows[j]) >> 14) * 154) >> 14;
    }
    const w = (clip(cosine(b) * 3, -16384, 16384) * cosine(o)) >> 14;
    const x = AWAY - ((((ROCKS * w) >> 14) * sine(a)) >> 14), y = (ROCKS * cosine(a)) >> 14;
    s.glow[i] = g;
    for (let l = 0; l < 2; l++) {
      const u = (l ? -APART : APART) - y, m = (x * x + u * u) | 1, z = Math.clz32(m) >> 1, r = s.lean[((m << (2 * z)) >>> 22) - 256];
      s.ring[i * 4 + l * 2] = (((x * c - u * d) >> 14) * r) >> (16 - z), s.ring[i * 4 + l * 2 + 1] = (((x * d + u * c) >> 14) * r) >> (16 - z);
      s.wide[i * 2 + l] = min(65535, div(blunt << 10, max(1, m >> 14)));
    }
  }
}

export function draw(display, params) {
  const s = params.st, { far, lean, share, all, log, pin, thin, bright, bell, ring, wide, glow, sky, silver, mx, my, ox, oy } = s;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // how far it is to every middle, and the way there
    const r = s.r, vx = s.vx, vy = s.vy;
    let low = 65535;
    for (let i = 0; i < 3; i++) {
      const X = x * 256 - mx[i], Y = y * 256 - my[i], q = (X * X + Y * Y) | 1, z = Math.clz32(q) >> 1, j = ((q << (2 * z)) >>> 22) - 256;
      r[i] = far[j] >> z, vx[i] = (X * lean[j]) >> (16 - z), vy[i] = (Y * lean[j]) >> (16 - z);
      if (r[i] < low) low = r[i];
    }
    // the three run into one another, so the scratches turn from the one to the next
    let sum = 0, gx = 0, gy = 0;
    for (let i = 0; i < 3; i++) {
      const j = (r[i] - low) >> 5;
      if (j > 767) continue;
      const w = share[j];
      sum += w, gx += w * vx[i], gy += w * vy[i];
    }
    const j = (sum - 4096) >> 4;
    gx = (((gx >> 12) * all[j]) >> 15) + ox, gy = (((gy >> 12) * all[j]) >> 15) + oy;
    const q = (gx * gx + gy * gy) | 1, z = Math.clz32(q) >> 1, e = ((q << (2 * z)) >>> 22) - 256, len = far[e] >> z;
    gx = (gx * lean[e]) >> (16 - z), gy = (gy * lean[e]) >> (16 - z);
    const n = clip((low - log[j] + s.lift + ((ox * (x - 32) + oy * (y - 64)) >> 6)) >> 6, 0, RINGS - 1);
    // where they cross, and hard by a middle, they lie every way and the light spreads over them
    let loose = low < 8192 ? pin[low >> 6] : 0;
    if (len < 16384) loose += ((((16384 - len) * (16384 - len)) >> 14) * 39322) >> 14;
    let R = 0, G = 0, B = 0;
    for (let l = 0; l < 2; l++) {
      const a = (gx * ring[n * 4 + l * 2 + 1] - gy * ring[n * 4 + l * 2]) >> 14, v = loose + wide[n * 2 + l] + 32, o = 26 - Math.clz32(v), i = (o << 5) + ((v >> o) & 31);
      const b = (((a * a) >> 14) * thin[i]) >>> 16;
      if (b > 511) continue;
      const p = min(511, (((bell[b] * bright[i]) >> 12) * glow[n]) >> 11) * 3, ink = l ? silver : sky;
      R += ink[p], G += ink[p + 1], B += ink[p + 2];
    }
    display.setPixel(x, y, min(255, R), min(255, G), min(255, B));
  }
}
