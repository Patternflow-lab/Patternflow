// ===== Patternflow pattern =====
// Title:   Sympathetic Swing
// Family:  hung-lamps
// Idea:    Seen from above. Two lamps hang on long cords from one beam over a
//          pale floor, and ten thin walls stand on it. One lamp is mint and
//          the other wine, and where both of them reach the floor it is white.
//          Every wall keeps both lights from a strip of it, each on its own
//          side, so a shadow of the one is filled with the colour of the
//          other. Where the two lie over each other it is black. A shadow
//          starts at the foot of its wall as a sharp edge and gets softer the
//          further it reaches, because a lamp is as broad as a hand. When a
//          lamp swings past a wall the shadow shuts on it like a fan and opens
//          on the far side. The beam gives a little, so the lamp that swings
//          wide hands its swing over to the other. Every twelve seconds one of
//          them hangs still and the other has all of it.
//          (Two pendulums on one support, called sympathetic pendulums, and
//          shadows with a soft edge as wide as the lamp makes them. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 822, sheet 824
// Round:   824
// ===============================
// @matrix 64x128
// @knobs Low=-1..1, Long=0..4, Rank=0..1, Bars=0.06..1
// Buttons: K1 tap strikes the beam. From the frame it is pressed both lamps drop, every shadow shoots out from the foot of its wall, and in seven tenths of a second the beam has sprung back. Where K1 has them low already it throws them up instead, and the shadows jump back to their walls
//
// Knob 1: Low. How low the lamps hang. At the bottom they are far up, the floor is lit evenly, and a shadow is a narrow strip along the foot of its wall. It opens in the middle. On the way up they come down to just over the walls, each in a smaller pool of its own light, and every shadow reaches further, until they run off the panel, lie over one another and turn a third of it black, and the walls in there are lines of light
// Knob 2: Long. How long the walls are. Down here they are ten pins, each with two thin needles of shadow, and the floor is nearly empty. It opens in the middle. Up here the longest would reach across the panel, and the floor is cut into broad fields of mint, wine and black with little white between them
// Knob 3: Rank. It opens at the bottom, where the walls stand about at every slant. On the way up each of them turns to face the same way and walks to its place in one line down the middle, and at the top they are the slats of a blind, all alike and the same way apart, with the shadows lying over one another down the panel
// Knob 4: Bars. It opens at the bottom, where the walls are solid. The first click cuts every wall in the middle and a blade of light comes through. From there on the cuts get wider and lie closer and closer together, so more come in from both ends, and at the top a wall is a fence and its shadow a sheaf of single rays that spread from its foot and blur
//
const W = 64, H = 128, N = 10;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
const SIZE = [256, 140, 384, 102, 230, 486, 128, 282, 90, 358]; // half of how long a wall is, 256 to an LED before K2
const SWING = [2880, 2100, 350], REACH = [38, 50]; // how fast the lamps swing, across and then down. The third is how fast the swing goes over from one to the other. 2^24 to a turn, in a 1024th of a second. And how far they swing, in LEDs
const SPRING = 717; // how long the beam gives after a tap, 1024 to a second
const HOME = [[17, 36], [47, 92]]; // where each lamp hangs when it hangs still
const LAMP = 2176, NEAR = 154; // how broad a lamp is, and how soft an edge is at the foot of a wall, 256 to an LED
const FAR = [737, 3359, 6200], TALL = 461; // how far a shadow reaches from the foot of a wall with K1 down, in the middle and up, for as far as the lamp is, 4096 to one, and how tall a wall is, 1024 to one
const STEP = 256, BACK = 1408, LEVEL = 33; // the light to an LED behind a wall goes by the wall some way back. That and how broad the lamp looks from there are in a table, by how far behind the wall the LED is for as far as the lamp is before it, STEP to one. The bars are in a table for LEVEL broadnesses of the lamp
const INK = [[150, 240, 200], [115, 15, 78]]; // the two lights. Together they are white

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0,
    // ph is the swing across, the swing down, whose turn it is, and the slow sway of the walls. give is how far a tap has the beam down, 4096 to all the way. from is where it was struck and hit how long ago. With up the lamps go up instead
    seed: Math.floor(Math.random() * 4294967296) >>> 0, ph: new Int32Array(4), give: 0, from: 0, hit: SPRING, up: 0,
    // lit is how much of each lamp an LED of the floor gets, 255 to all of it
    wall: [], lamp: [[0, 0], [0, 0]], lit: [new Uint8Array(W * H), new Uint8Array(W * H)],
    fall: new Int32Array(194), soft: new Int32Array(257), ga: new Int32Array(W), gb: new Int32Array(W),
    back: new Int32Array(BACK), broad: new Int32Array(BACK), comb: new Uint8Array(LEVEL * 64), was: 0, over: new Int32Array(BACK), ink: [new Int32Array(256), new Int32Array(256)],
  };
  for (let i = 0, v = 32768; i < 194; i++) s.fall[i] = v >> 1, v = (v * 63570) >> 16; // a bell, from the middle out
  for (let i = 0; i <= 256; i++) s.soft[i] = (i * i * (768 - 2 * i)) >> 16; // the soft edge of a shadow
  for (let i = 0; i < BACK; i++) s.back[i] = div(4096 * STEP, STEP + i), s.broad[i] = (LAMP * (4096 - s.back[i]) + NEAR * s.back[i]) >> 12, s.over[i] = div(524288, s.broad[i]);
  for (let i = 0; i < 256; i++) for (let j = 0; j < 2; j++) s.ink[j][i] = ((INK[j][0] * i) >> 8) | ((INK[j][1] * i) >> 8) << 10 | ((INK[j][2] * i) >> 8) << 20;
  const a = deal(s, 65536), b = deal(s, 65536), c = deal(s, 65536), d = deal(s, 65536), e = deal(s, N);
  for (let i = 0; i < 4; i++) s.ph[i] = deal(s, 65536) * 256;
  const mid = (((4 * 25034 + c) & 65535) >> 1) + sway(s.ph[3] >> 8, 4), lean = (mid & 32767) < 16384 ? -2700 : 2700; // in one line they all lean the way the wall in the middle does not, so K3 turns that one too
  for (let i = 0; i < N; i++) {
    const turn = ((i * 25034 + c) & 65535) >> 1, to = turn - lean > 16384 ? 32768 : 0;
    s.wall.push({ x: -1024 + ((((i * 49472 + a) & 65535) * 18432) >> 16), y: div((2 * i + 1) * 16896, N) - 512 + ((((i * 40503 + b) & 65535) - 32768) * 2304 >> 16),
      turn, by: to + lean - turn, size: SIZE[(i + e) % N], tall: 720 + ((((i * 47972 + d) & 65535) * 600) >> 16), fx: 0, fy: 0, c: 0, s: 0, l: 0, h: 0 });
  }
}
const sway = (slow, i) => (sine((slow * (((i * 13 + 5) & 7) + 6) + i * 9000) & 65535) * 5000) >> 14; // how far a wall has turned by itself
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

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  for (let i = 0; i < 3; i++) s.ph[i] = (s.ph[i] + SWING[i] * t) & 0xffffff;
  s.ph[3] = (s.ph[3] + 90 * t) & 0xffffff; // three minutes
  const a = s.ph[0] >> 8, b = s.ph[1] >> 8, e = s.ph[2] >> 8, slow = s.ph[3] >> 8;
  // the lamp that swings wide hands it over to the other, and they are a quarter of a swing apart, as two that hang from one beam are
  const ga = sine((e + 16384) & 65535), gb = sine(e);
  for (let i = 0; i < 2; i++) {
    const p = i ? b : a, r = REACH[i] * 256;
    s.lamp[0][i] = HOME[0][i] * 256 + ((((ga * sine(p)) >> 14) * r) >> 14);
    s.lamp[1][i] = HOME[1][i] * 256 + ((((gb * sine((p + 16384) & 65535)) >> 14) * r) >> 14);
  }
  const k1 = s.k[0] - 32768, k2 = s.k[1] >> 4, k3 = s.k[2] >> 4, walk = k3 + ((k3 * (4096 - k3) * 3) >> 14), face = 4096 - (((((4096 - k3) * (4096 - k3)) >> 12) * (4096 - k3)) >> 12), k4 = s.k[3] >> 4; // 4096 to all
  let low = FAR[1] + (((FAR[k1 < 0 ? 1 : 2] - FAR[k1 < 0 ? 0 : 1]) * (k1 >> 3)) >> 12);
  if (input && input.btnPressed && input.btnPressed[0]) s.from = s.give, s.hit = 0, s.up = low > 4800 ? 1 : 0;
  s.hit = min(SPRING, s.hit + t);
  const x = 4096 - div((s.hit - GLIDE) * 4096, SPRING - GLIDE); // down as fast as a knob goes, and softly back. Tapped again before that it stays down, so quick taps do not flicker
  s.give = s.hit < GLIDE ? s.from + div((4096 - s.from) * s.hit, GLIDE) : (((x * x) >> 12) * (12288 - 2 * x)) >> 12;
  low += s.up ? -((((low * 7) >> 4) * s.give) >> 12) : ((min(FAR[2], (low * 27) >> 4) - low) * s.give) >> 12;
  s.even = 2200 + (((FAR[1] - low) * 45) >> 8); // the lower a lamp the smaller the pool of light under it and the darker the floor further off
  s.z = TALL + div(TALL * 4096, low); // how high the lamps hang, 1024 to one
  s.bar = 256 - min(k4 >> 3, 40) - ((k4 * 158) >> 12), s.cell = 180 + (((4096 - k4) * 306) >> 12); // every wall is cut in the middle at once, and the cuts come closer and closer together
  s.cell += (s.cell * max(0, k2 - 2048) * 5) >> 14; // walls that K2 stretches have their bars further apart
  if (s.bar !== s.was) s.was = s.bar, comb(s);
  const long = 128 + ((k2 * 3686) >> 12) + ((((k2 * k2) >> 12) * 300) >> 12); // 256 to one
  for (let i = 0; i < N; i++) {
    const w = s.wall[i], c = 4096 - face; // a wall turns and sinks first, and walks after
    w.fx = w.x + (((32 * 256 - w.x) * walk) >> 12), w.fy = w.y + (((1900 + i * 3640 - w.y) * face) >> 12);
    const turn = w.turn + ((w.by * face + sway(slow, i) * c) >> 12);
    w.c = sine((turn + 16384) & 65535), w.s = sine(turn & 65535);
    w.l = clip(((w.size + (((520 - w.size) * k3) >> 12)) * long) >> 8, 24, 6200), w.h = (TALL * (w.tall + (((410 - w.tall) * face) >> 12))) >> 10;
  }
}

function comb(s) { // how much of a wall there is at 64 places from one bar to the next, seen so and so broad, 255 to all of it
  const { bar } = s, gap = (256 - bar) >> 1;
  for (let n = 0; n < LEVEL; n++) {
    const b = max(1, n * 4);
    for (let i = 0; i < 64; i++) {
      const lo = i * 4 + 258 - b, hi = lo + 2 * b;
      s.comb[n * 64 + i] = min(255, div((((hi >> 8) - (lo >> 8)) * bar + clip((hi & 255) - gap, 0, bar) - clip((lo & 255) - gap, 0, bar)) * 128, b));
    }
  }
}
function cast(s, lit, lx, ly) { // the shadows of one lamp
  const { soft, back, broad, over: part, comb } = s, Z = s.z, solid = s.bar >= 256;
  lit.fill(255);
  for (const w of s.wall) {
    let nx = -w.s, ny = w.c, D = ((lx - w.fx) * nx + (ly - w.fy) * ny) >> 14; // how far the lamp is from the line the wall stands on. The shadow lies on the other side of that
    if (D < 0) D = -D, nx = -nx, ny = -ny;
    if (D < 16) continue;
    const L = w.l, sl = ((lx - w.fx) * w.c + (ly - w.fy) * w.s) >> 14, Q = min(65535, div(D * w.h, Z - w.h)), wq = 256 + ((Q * 22) >> 6), half = wq >> 1, rq = div(1 << 24, wq); // how far along the wall the lamp is, how far the shadow reaches, and how soft its end is
    const M = div(1048576, ((1536 + ((L * 3) >> 3)) * s.cell) >> 8), far = div(STEP << 16, D), off = sl * M, dq = -256 * nx, ds = 256 * w.c, dt = Math.floor((-nx * far) / 64); // M is the bars to an LED, and a long wall has broader ones
    // The LEDs a shadow lies on are between four straight lines, and between four more, closer in, no light of the lamp gets past the wall. The lines are taken a little wide, and what an LED gets is worked out in whole numbers below
    const X0 = 128 - w.fx, Y0 = 128 - w.fy, ex = -nx / 64, ey = -ny / 64, dx = w.c / 64, dy = w.s / 64, q0 = -(X0 * nx + Y0 * ny) / 16384, s0 = (X0 * w.c + Y0 * w.s) / 16384;
    const A = (sl - L - LAMP) / D, B = (sl + L + LAMP) / D, wide = L + NEAR, a = (sl - L + LAMP) / D, b = (sl + L - LAMP) / D, tight = L - NEAR;
    const line = [[q0 + 128, ex, ey], [Q + half - q0, -ex, -ey],
      [wide - s0 - q0 * A + (A < 0 ? -128 * A : 0), -dx - ex * A, -dy - ey * A], [wide + s0 + q0 * B + (B > 0 ? 128 * B : 0), dx + ex * B, dy + ey * B],
      [q0 - 160, ex, ey], [Q - half - 32 - q0, -ex, -ey], [tight - s0 - q0 * a, -dx - ex * a, -dy - ey * a], [tight + s0 + q0 * b, dx + ex * b, dy + ey * b]];
    const side = [[], [], [], []], top = [0, 0], low = [H - 1, H - 1]; // the lines on the left and on the right of it, and the same for the inner ones
    const keep = (i, c, k) => { // only the rows where c + k * y is not below 0
      if (k > 0.001) top[i] = max(top[i], -c / k);
      else if (k < -0.001) low[i] = min(low[i], -c / k);
      else if (c < 0) low[i] = -9;
    };
    line.forEach(([c, x, y], i) => {
      const inner = i >> 2;
      if (abs(x) > 4) side[inner * 2 + (x < 0 ? 1 : 0)].push([-c / x, -y / x]);
      else keep(inner, inner ? c - 256 : c + 256, y); // it lies nearly flat
    });
    for (const e of side[0]) { // and only those where every left line is left of every right one
      keep(0, W + 2 - e[0], -e[1]);
      for (const g of side[1]) keep(0, g[0] - e[0] + 2, g[1] - e[1]);
    }
    for (const g of side[1]) keep(0, g[0] + 2, g[1]);
    if (top[0] > low[0]) continue;
    const beside = abs(sl) - L, thin = beside > 0 ? min(Q, div(D * 2 * L, beside)) : Q, brief = thin < 768; // how broad it is where the lamp is nearly in line with the wall. Less than three LEDs of shadow fade away while the lamp goes over that line
    if (brief) low[1] = -9;
    for (let y = Math.floor(top[0]), last = min(H - 1, Math.floor(low[0]) + 1); y <= last; y++) {
      const reach = (i, v) => side[i].reduce((u, e) => (i & 1 ? min : max)(u, e[0] + e[1] * y), v); // the innermost of the lines on one side, in this row
      const f = reach(0, 0), g = reach(1, W), all = y >= top[1] && y <= low[1], fi = all ? reach(2, 0) : W, gi = all ? reach(3, W) : 0;
      if (f > g + 1) continue;
      const from = max(0, Math.floor(f) - 1), to = min(W - 1, Math.floor(g) + 2), X = from * 256 + X0, Y = y * 256 + Y0;
      let into = to + 1, out = to; // the LEDs of this row between the inner lines
      if (fi + 2 < gi) into = max(from, Math.floor(fi) + 2), out = min(to, Math.floor(gi) - 1);
      if (into > out) into = to + 1, out = to;
      let q14 = -(X * nx + Y * ny), s14 = X * w.c + Y * w.s, i = y * W + from;
      // From an LED back to the wall. back is where along the wall the light to it goes by, broad is how broad the lamp looks from there
      const rim = (n) => { // the LEDs that see some of the lamp
        if (n <= 0) return;
        const qa = q14 >> 14, qb = (q14 + dq * n) >> 14;
        if (!brief && min(qa, qb) >= 128 && Q - max(qa, qb) >= half) { // none of them is near the foot of the wall or the end of the shadow
          let t = qa * far, along = s14 - sl * 16384;
          q14 += dq * n, s14 += ds * n;
          for (; n > 0; n--, i++, t += dt, along += ds) {
            const k = t >> 16, at = ((along >> 14) * back[k]) >> 12;
            let a = soft[clip(128 + (((L - abs(sl + at)) * part[k]) >> 12), 0, 256)];
            if (!solid) a = (a * comb[min(LEVEL - 1, (broad[k] * M) >> 15) * 64 + (((at * M + off) >> 14) & 63)]) >> 8;
            lit[i] = (lit[i] * (256 - a)) >> 8;
          }
          return;
        }
        for (; n > 0; n--, i++, q14 += dq, s14 += ds) {
          const q = q14 >> 14, over = Q - q; // how far it is behind the wall, and how far inside the end of the shadow
          if (q <= -128 || over <= -half || !lit[i]) continue;
          const k = min(BACK - 1, (max(0, q) * far) >> 16), at = (((s14 >> 14) - sl) * back[k]) >> 12, m = L - abs(sl + at);
          if (m <= -broad[k]) continue;
          let a = soft[clip(128 + ((m * part[k]) >> 12), 0, 256)];
          if (over < half) a = (a * soft[128 + ((over * rq) >> 17)]) >> 8;
          if (!solid) a = (a * comb[min(LEVEL - 1, (broad[k] * M) >> 15) * 64 + (((at * M + off) >> 14) & 63)]) >> 8;
          if (q < 128) a = (a * (q + 128)) >> 8;
          if (brief) a = div(a * thin, 768);
          lit[i] = (lit[i] * (256 - a)) >> 8;
        }
      };
      rim(into - from);
      const n = out - into + 1;
      for (let j = 0, t = (q14 >> 14) * far, along = s14 - sl * 16384; j < n; j++, i++, t += dt, along += ds) {
        const k = t >> 16;
        lit[i] = solid ? 0 : (lit[i] * (256 - comb[min(LEVEL - 1, (broad[k] * M) >> 15) * 64 + ((((((along >> 14) * back[k]) >> 12) * M + off) >> 14) & 63)])) >> 8;
      }
      q14 += dq * n, s14 += ds * n;
      rim(to - out);
    }
  }
}
function stand(s) { // the walls themselves. Their upper edge gets all there is of both lamps, so it is a line of light wherever a shadow lies behind it
  const [la, lb] = s.lit, solid = s.bar >= 256;
  for (const w of s.wall) {
    const flat = abs(w.c) >= abs(w.s), M = div(1048576, ((1536 + ((w.l * 3) >> 3)) * s.cell) >> 8);
    const reach = (w.l * (flat ? abs(w.c) : abs(w.s))) >> 14, mid = flat ? w.fx : w.fy, end = flat ? W : H, wide = flat ? H : W;
    const slope = flat ? div(w.s << 12, w.c) : div(w.c << 12, w.s);
    for (let i = max(0, (mid - reach - 128) >> 8), z = min(end - 1, (mid + reach + 128) >> 8); i <= z; i++) {
      const on = i * 256 + 128 - mid, c = (flat ? w.fy : w.fx) + ((on * slope) >> 12);
      for (let j = (c >> 8) - 1; j <= (c >> 8) + 1; j++) {
        if (j < 0 || j >= wide) continue;
        const X = flat ? on : j * 256 + 128 - w.fx, Y = flat ? j * 256 + 128 - w.fy : on;
        const d = abs((Y * w.c - X * w.s) >> 14), at = (X * w.c + Y * w.s) >> 14;
        let a = (clip(290 - d, 0, 256) * clip(w.l - abs(at) + 128, 0, 256)) >> 8;
        if (!solid) a = (a * s.comb[(M >> 8) * 64 + (((at * M) >> 14) & 63)]) >> 8;
        const o = flat ? j * W + i : i * W + j;
        la[o] += ((255 - la[o]) * a) >> 8, lb[o] += ((255 - lb[o]) * a) >> 8;
      }
    }
  }
}
function pool(s, v) { // how bright a lamp is so far off, 16384 right under it
  const d = v >> 4, q = d * d, i = min(192, q >> 15);
  return s.fall[i] + (((s.fall[i + 1] - s.fall[i]) * ((q >> 7) & 255)) >> 8);
}

export function draw(display, params) {
  const s = params.st, { lamp, lit, ga, gb, even } = s, pools = 4096 - even, [A, B] = lit, [ia, ib] = s.ink;
  cast(s, A, lamp[0][0], lamp[0][1]), cast(s, B, lamp[1][0], lamp[1][1]), stand(s);
  for (let x = 0; x < W; x++) ga[x] = pool(s, x * 256 + 128 - lamp[0][0]), gb[x] = pool(s, x * 256 + 128 - lamp[1][0]);
  for (let y = 0, i = 0; y < H; y++) {
    const ya = (pool(s, y * 256 + 128 - lamp[0][1]) * pools) >> 14, yb = (pool(s, y * 256 + 128 - lamp[1][1]) * pools) >> 14;
    for (let x = 0; x < W; x++, i++) {
      const c = ia[(A[i] * (even + ((ga[x] * ya) >> 14))) >> 12] + ib[(B[i] * (even + ((gb[x] * yb) >> 14))) >> 12];
      display.setPixel(x, y, min(255, c & 1023), min(255, (c >> 10) & 1023), min(255, c >> 20));
    }
  }
}
