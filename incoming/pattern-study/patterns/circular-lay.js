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
// Buttons: K2 tap sends every arm a quarter of a turn on round its middle, the way it is going. It sets off from the three middles in the frame it is pressed and runs outward, brighter as it goes by, so the arms bend and then catch up. A ring takes eight tenths of a second, the panel a little over one, and the arms go on from where they came to. Tapped again within 1.4 seconds it sends them by as much less, and less again with K2 or K3 up
//
// Knob 1: Wind. How much later the rim rocks than the middle. At the bottom the whole plate rocks as one and the light lies in straight wedges through each middle. It opens a third of the way up, with half a turn in each arm. Up here every arm goes round its middle more than once. The ring halfway out stays as it is while the knob is turned, and the rest winds about it. With K3 up it is how many bands lie over the panel
// Knob 2: Hone. How true the scratches lie. Down here they lie so many ways that every arm is a flat sheet, and blue, silver and the white where the two overlap cover the plate. It opens halfway up, with arms as broad as a finger. Up here the light is drawn into wires, and the blue ones move away from the silver ones until they stand evenly round each middle
// Knob 3: Open. Whether the scratches close. Down here they are rings. On the way up they straighten, and at the end they run slantwise over the whole panel and bend only a little where the middles were. The arms come off the middles and travel over the panel as bands
// Knob 4: Merge. How far apart the three middles lie. Down here there are three. On the way up they come together, and at the end there is one in the middle of the panel with two blue arms and two silver ones that fill it

const W = 64, H = 128;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [65536 / 3, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const ROCK = 1233618, SWING = 155345, TURN = 59919, WALK = 73430, CLIMB = 86784; // what goes by in a 1024th of a second, 2^32 to a round: a ring rocks once in 3.4 seconds, the way it goes round comes back in 27, the lamps go round in 70, and the middles wander in 57 and 48
const LATE = 169623, LATER = 21360; // how late the rim is at the end of K1, 65536 to a round of the rocking and of the swing
const KEEP = 8192; // how much of that stays at the bottom of K1 when K3 has drawn the scratches straight. Without it every LED would light at once
const RINGS = 1024; // the rings of the plate, four to an LED
const ACROSS = 35, DOWN = 67;
const MIDDLE = [[9, 22], [56, 66], [6, 110]], ONE = [40, 56]; // where the plate is ground round, and where K4 takes the three

const ROCKS = 6554, AWAY = 1311, ASIDE = 1200, APART = 3277; // how far a ring rocks, how far off the lamps stand, how much farther while it rocks flat, and how far each is from the line between them, 16384 to one
const LEAN = [10278, 8652]; // the way the scratches lie when K3 has drawn them straight, 16384 to one, and how much of the lay it is by then
const HITS = 12, HIT = 2560, FRONT = 1600, OVER = 800, GLOW = 900, CALM = 1400, SWEEP = 16384; // a tap: how many at once, how long one lasts, how long it takes to the last ring, how long a ring takes to come round, how long it glows, how long before the next tap counts in full, 1024 to a second, and how far the arms go round, 65536 to a turn
const SKY = [[0, 0, 0], [5, 8, 51], [33, 56, 214], [26, 115, 255], [89, 199, 255]], SILVER = [[0, 0, 0], [5, 8, 23], [50, 64, 124], [214, 217, 224], [255, 255, 247]]; // the light of the two lamps, from none to all of it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0,
    seed: Math.floor(Math.random() * 4294967296) >>> 0, rock: 0, swing: 0, turn: 0, walk: 0, climb: 0,
    age: new Int32Array(HITS).fill(HIT), hard: new Int32Array(HITS), shove: new Int32Array(HITS), next: 0, calm: CALM, over: 0,
    far: new Uint16Array(769), blend: new Uint16Array(2304), tan: new Uint16Array(257), loose: new Uint16Array(257), side: new Uint16Array(512), // the root of a number from a quarter to one, how much nearer two middles are together, 32 to an LED of how much farther off the one is, and the angle a slope belongs to
    thin: new Uint32Array(416), bright: new Uint16Array(416), bell: new Uint16Array(256), cast: new Uint16Array(256), lit: new Uint16Array(416), sky: new Uint32Array(448), silver: new Uint32Array(448), // red, green and blue in one number, ten bits each
    way: new Uint16Array(RINGS * 2), wide: new Uint16Array(RINGS * 2), glow: new Uint16Array(RINGS), level: new Int16Array(DOWN * ACROSS), // level: how far up the plate a place lies, 64 to an LED, at every other LED and one beyond the edges
    mx: new Int32Array(3), my: new Int32Array(3), ox: 0, oy: 0, own: 0, lift: 0, hit: new Int32Array(HITS), glows: new Int32Array(HITS), shoves: new Int32Array(HITS),
    at: [new Int32Array(33), new Int32Array(33)], ways: [new Int32Array(33), new Int32Array(33)], lost: [new Int32Array(33), new Int32Array(33)],
  };
  s.rock = deal(s, 65536) * 65536, s.turn = deal(s, 65536) * 65536, s.walk = deal(s, 65536) * 65536, s.climb = deal(s, 65536) * 65536;
  s.swing = (deal(s, 9000) - 4500 + deal(s, 2) * 32768) * 65536 >>> 0;
  for (let i = 0; i < 768; i++) s.far[i] = root((256 + i) * 4194304);
  s.far[768] = 65535;
  for (let i = 0, e = 16777216, v = 139548960; i < 2304; i++) s.blend[i] = v >> 16, v -= Math.floor(e * 524288 / (16777216 + e)), e = Math.floor(e * 16733582 / 16777216);
  for (let i = 0, e = 16777216, by = 16775168; i < 256; i++) s.bell[i] = e >> 12, e = Math.floor(e * by / 16777216), by = Math.floor(by * 16773121 / 16777216);
  s.bell[255] = 0;
  for (let i = 0, a = 0; i <= 256; i++) {
    while (a < 8192 && sine(a) * 256 < i * cosine(a)) a++;
    s.tan[i] = a;
  }
  for (let i = 0; i < 512; i++) s.side[i] = sine(i * 64 + 32);
  for (let i = 0; i <= 256; i++) { // where the scratches cross they lie every way, and the light spreads over them
    const n = 16384 - root(i * 1048576);
    s.loose[i] = (((n * n) >> 14) * 9830) >> 14;
  }
  for (let i = 0; i < 416; i++) { // how far the light is spread, 32 steps to a doubling: what to multiply by for it, and how bright that leaves it
    const v = ((65 + 2 * (i & 31)) * (1 << (i >> 5))) >> 1;
    s.thin[i] = div(94896128, root(v * 16384)), s.bright[i] = 850 + ((3246 * min(4096, div(10401792, v + 983))) >> 12);
  }
  for (let i = 0; i < 448; i++) {
    const h = min(i, 255), a = h >> 6, f = (h & 63) * 2;
    for (let c = 0; c < 3; c++) s.sky[i] = s.sky[i] << 10 | (SKY[a][c] + (((SKY[a + 1][c] - SKY[a][c]) * f) >> 7)), s.silver[i] = s.silver[i] << 10 | (SILVER[a][c] + (((SILVER[a + 1][c] - SILVER[a][c]) * f) >> 7));
  }
}
const root = (v) => Math.floor(Math.sqrt(v)); // the whole part of a square root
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
const half = (v) => (v << 16) >> 16; // the short way round from one angle to another
function angle(tan, x, y) { // the way something points, 65536 to a turn
  const a = abs(x), b = abs(y);
  let t = a > b ? tan[div(b << 8, a)] : b ? 16384 - tan[div(a << 8, b)] : 0;
  if (x < 0) t = 32768 - t;
  return y < 0 ? -t : t;
}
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
  s.ox = (LEAN[0] * k3) >> 14, s.oy = (LEAN[1] * k3) >> 14, s.own = 16384 - ((13435 * k3) >> 14), s.lift = (3379 * k4) >> 14;
  // K2 draws the light together: from two sheets that cover the plate, over broad arms, to wires that stand evenly round every middle
  const full = max(0, 16384 - (k2 >> 1)), cut = max(0, (k2 >> 1) - 16384), keep = 16384 - cut, less = (keep * keep) >> 14;
  const blunt = 1300 + ((13799 * ((less * keep) >> 14)) >> 14) + ((40000 * full) >> 14), flat = (44 * full) >> 14, steep = 256 + ((320 * full) >> 14), part = (-4200 * cut) >> 14;
  for (let i = 0; i < 255; i++) s.cast[i] = s.bell[min(255, (max(0, i - flat) * steep) >> 8)];
  for (let i = 0; i < 416; i++) s.lit[i] = s.bright[i] + (((3000 - s.bright[i]) * full) >> 14);
  // a tap sends the arms on round their middles, the way they are going. One that comes soon after another sends them and glows by as much less, so quick taps do not flicker
  if (input && input.btnPressed && input.btnPressed[1]) {
    if (s.age[s.next] < HIT) s.over += s.shove[s.next];
    s.age[s.next] = 80, s.hard[s.next] = div(s.calm * 16384, CALM), s.shove[s.next] = (s.hard[s.next] * (((cosine(s.swing >>> 16) < 0 ? SWEEP : -SWEEP) * (16384 - ((cut * 12 + k3 * 5) >> 4))) >> 14)) >> 14, s.calm = 0, s.next = (s.next + 1) % HITS;
  }
  s.calm = min(CALM, s.calm + t);
  let n = 0;
  for (let i = 0; i < HITS; i++) {
    if (s.age[i] >= HIT) continue;
    s.age[i] += t;
    if (s.age[i] < HIT) s.hit[n] = s.age[i], s.glows[n] = s.hard[i], s.shoves[n++] = s.shove[i];
    else s.over = s.over + s.shove[i] & 65535;
  }
  // every ring rocks on its own, the farther out the later. A lamp shines where the scratches lie across the way from the ring to it
  const k = k1 >> 2, bent = (k * (24576 - (k >> 1))) >> 14, late = bent + ((((KEEP * (16384 - bent)) >> 14) * ((k3 * (32768 - k3)) >> 14)) >> 14), lag = ((LATE >> 4) * late) >> 10, lag2 = (LATER * late) >> 14, still = 2048 + ((240 * k3) >> 14); // K1 winds the plate about a ring halfway out, which stays as it is
  const turn = s.turn >>> 16, way = [0, 0], wide = [0, 0];
  let glow = 256;
  for (let i = 0, e = 16777216; i <= RINGS; i += 4) { // one to an LED, and three between it and the last
    const off = (((4096 - (e >> 12)) * (16384 - k3) + ((i * 8800) >> 10) * k3) >> 14) - still, a = (s.rock >>> 16) - ((off * lag) >> 12), b = (s.swing >>> 16) - ((off * lag2) >> 12);
    e = Math.floor(e * 64605 / 65536);
    const thick = div((260000 >> 4) * (16384 - k3) >> 10, (i + 4) * (i + 4)); // close in an arm is thinner than an LED, and its light is spread over one
    let o = s.over, g = 256;
    for (let j = 0; j < n; j++) {
      const q = s.hit[j] - ((i * FRONT) >> 10);
      if (q <= 0) continue;
      o += q < OVER ? (soft((q * 5242) >> 8) * s.shoves[j]) >> 14 : s.shoves[j];
      if (q >= GLOW) continue;
      const z = 16384 - ((max(0, q - 102) * 21025) >> 10), zz = (z * z) >> 14;
      g += (((((min(16384, q * 160) * ((zz * zz) >> 14)) >> 14) * s.glows[j]) >> 14) * 90) >> 14;
    }
    const w = clip(cosine(b) * 3, -16384, 16384);
    const x = AWAY + ((ASIDE * (16384 - ((w * w) >> 14))) >> 14) - ((((ROCKS * w) >> 14) * sine(a)) >> 14), y = (ROCKS * cosine(a)) >> 14;
    for (let l = 0; l < 2; l++) {
      const u = (l ? -APART : APART) - y, to = angle(s.tan, x, u) + turn + o + (l ? -part : part), by = i ? half(to - way[l]) : 0;
      const far = min(65535, div(blunt << 8, max(1, (x * x + u * u) >> 14)) + 32 + thick + (((by >> 3) * (by >> 3)) >> 10)); // where the ring next to it leans another way the light spreads as well
      if (i) for (let j = 0; j < 4; j++) s.way[(i - 4 + j) * 2 + l] = way[l] + ((by * j) >> 2), s.wide[(i - 4 + j) * 2 + l] = wide[l] + (((far - wide[l]) * j) >> 2);
      way[l] = to, wide[l] = far;
    }
    if (i) for (let j = 0; j < 4; j++) s.glow[i - 4 + j] = glow + (((g - glow) * j) >> 2);
    glow = g;
  }
}

function across(s, j, o) { // how far up the plate every other LED of a line lies, the way up from there, and how loose the scratches are
  const r = s.level, at = s.at[o], to = s.ways[o], lost = s.lost[o];
  for (let i = 0, p = (j + 1) * ACROSS + 1; i < 33; i++, p++) {
    const gx = r[p + 1] - r[p - 1], gy = r[p + ACROSS] - r[p - ACROSS];
    at[i] = clip(r[p], 0, RINGS * 16 - 1), to[i] = angle(s.tan, gx, gy), lost[i] = s.loose[min(256, (gx * gx + gy * gy) >> 8)];
  }
}

function away(far, x, yy) { // how far off a middle is, 256 to an LED
  const q = x * x + yy, z = Math.clz32(q) >> 1, m = (q << (2 * z)) >>> 0, h = m >>> 22, a = far[h - 256];
  return (a + (((far[h - 255] - a) * ((m >>> 14) & 255)) >> 8)) >> z;
}
const both = (blend, a, b) => min(a, b) - blend[min(2303, abs(a - b) >> 3)]; // the nearer of two, and nearer still where they are as near as one another, so that the one runs into the other

export function draw(display, params) {
  const s = params.st, { far, blend, thin, lit, cast, side, way, wide, glow, sky, silver } = s;
  // the three middles run into one another, and the level goes up from all of them
  const xa = -512 - s.mx[0], xb = -512 - s.mx[1], xc = -512 - s.mx[2];
  for (let j = 0, p = 0; j < DOWN; j++) {
    const y = j * 2 - 2, a = y * 256 - s.my[0], b = y * 256 - s.my[1], c = y * 256 - s.my[2], ya = a * a | 1, yb = b * b | 1, yc = c * c | 1;
    const up = (s.ox * 46 + s.oy * (y - 20)) >> 6; // 80 and 44 more, so that it starts at nothing in the corner
    for (let i = 0; i < ACROSS; i++) s.level[p++] = ((((both(blend, both(blend, away(far, xa + i * 512, ya), away(far, xb + i * 512, yb)), away(far, xc + i * 512, yc)) + s.lift) * s.own) >> 14) + up + ((s.ox * i) >> 5)) >> 2;
  }
  across(s, 0, 0);
  for (let y = 0; y < H; y++) {
    const o = (y >> 1) & 1, p = o ^ 1, at = s.at[o], to = s.ways[o], lost = s.lost[o];
    if (!(y & 1)) across(s, (y >> 1) + 1, p);
    else for (let i = 0; i < 33; i++) at[i] = (at[i] + s.at[p][i]) >> 1, to[i] += half(s.ways[p][i] - to[i]) >> 1, lost[i] = (lost[i] + s.lost[p][i]) >> 1;
    for (let x = 0; x < W; x++) {
      const i = x >> 1, odd = x & 1, n = odd ? (at[i] + at[i + 1]) >> 5 : at[i] >> 4, t = odd ? to[i] + (half(to[i + 1] - to[i]) >> 1) : to[i], loose = odd ? (lost[i] + lost[i + 1]) >> 1 : lost[i];
      let R = 0, G = 0, B = 0;
      for (let l = 0; l < 2; l++) { // what one lamp throws back from a ring, by how far its scratches lie from across
        const v = loose + wide[n * 2 + l], h = 26 - Math.clz32(v), j = (h << 5) + (v >> h) - 32, b = min(255, (side[((way[n * 2 + l] - t) >> 6) & 511] * thin[j]) >>> 20);
        const ink = (l ? silver : sky)[(((cast[b] * lit[j]) >> 12) * glow[n]) >> 12];
        R += ink >>> 20, G += (ink >> 10) & 1023, B += ink & 1023;
      }
      display.setPixel(x, y, min(255, R), min(255, G), min(255, B));
    }
  }
}
