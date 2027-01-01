// ===== Patternflow pattern =====
// Title:   Easy Axis
// Family:  easy-axes
// Idea:    One hatch of straight lines, eight LEDs apart, and nothing else. The
//          panel is made of square sheets, 64, 32 and 16 LEDs across, and a
//          sheet can only rest in two ways, with its lines across or upright.
//          Every seven seconds it goes from the one to the other, a quarter
//          turn on the spot. The upper half of the panel turns one way round
//          and the lower half the other, like two gears. While a sheet turns
//          it tips back, so its lines spread from a point like rails, and when
//          it lies flat again they run on into the sheet beside it and the
//          edge between the two is gone. The turns go over the panel one after
//          another. A line has its colour from the way it lies and from nothing
//          else, as if the light came from one corner. Across it is coral and
//          upright it is green, and on the way between it goes through cream
//          on the side of the light and through blue in the shade.
//          (A crystal of iron is magnetised most easily along its edges. Each
//          part of it has chosen one of them, a field turns them part by part,
//          and under polarised light each way has its own shade. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 823, sheet 825
// Round:   825
// ===============================
// @matrix 64x128
// @knobs Cut=-1..2, Bend=0..4, Tip=0..1, Twist=0.06..1
// Buttons: K4 tap sends a wave out from the middle of the panel. From the frame it is pressed it pushes the lines aside, round the middle, and it is past the corners in a second. They go back to where they were and take the colour of the way they lean while it goes by. Tapped again at once it sends a smaller one after it
//
// Knob 1: Cut. How small the sheets are cut. At the bottom there are two, each half of the panel, seen from so near that the lines are twice as broad. It opens a third of the way up, with one of them whole and the other in pieces. On the way up one sheet after another falls into four, until there are 128 tiles of 8 LEDs and each holds one short piece of line, like a field of compass needles. They are never quite at rest. The places where they turn are broad walls, and the walls roll over the panel
// Knob 2: Bend. What a line does on its way through a sheet. Down here every sheet is rings round one point, near a corner of it. It opens in the middle, where the lines are straight. Up here they are folded into a zigzag, one leg in the light and one in the shade, like pleated cloth
// Knob 3: Tip. How far the sheets lean back. Down here they lie flat when they rest. On the way up the lines of each run together at a point beside its middle, and up here its far edge lies over the horizon, so there is black behind a fan of rays that get as broad as they get near
// Knob 4: Twist. How far the middle of a big sheet is wound round. Down here it is not. On the way up the lines curl into an S and then into a whirl of every colour, and the edge of the sheet stays where it is
const W = 64, H = 128;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [65536 / 3, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
const SIZES = 4, BASE = [0, 2, 10, 42], PIECES = 170; // sheets of 64 LEDs, of 32, of 16 and of 8, and where each size begins in the lists
const BEAT = 2341, DRIFT = 78; // in a 1024th of a second, how far it is to the next turn of a sheet, 2^24 to all of it, and how far the way the turns go over the panel comes round, 2^24 to a circle
const QUICK = [1320, 2000, 1500, 1150]; // the seven seconds from one turn to the next over how long a sheet of each size takes for it, 1024 to one. A sheet of 64 takes its time, and a tile is hardly ever at rest
const ORDER = [0, 22200, 24400, 26600, 28900, 31500, 34500, 37500]; // when the sheets of 32 LEDs fall apart
const STRAY = [9000, 29000, 8000, 8000]; // how far off its time a piece may be, 65536 to a beat
const BACK = 11500, FAR = 17000; // how far a piece tips back halfway through a turn, and how far K3 tips it. At 16384 the far edge of a sheet that turns comes to the horizon. K3 takes the middle back with it
const ASIDE = 12; // how far beside the middle of a sheet of 64 LEDs the point is that its lines run to
const THICK = 384; // half of how broad a line is, 256 to an LED. They lie 8 LEDs apart
const WHIRL = 33000; // how far K4 twists the middle of a sheet, 65536 to a turn
const HIT = 1700, RUN = 17, BROAD = 64, PUSH = 11; // a tap: how long it lasts, 1024 to a second, how many half LEDs it goes in a tenth of that, how broad it is, and how far it pushes the lines aside
const INK = [[255, 165, 145], [255, 250, 235], [0, 145, 112], [28, 76, 165]]; // the colour of a line by the way it lies: across, falling to the right, upright, and the slant that lies in the shade

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), fall: 0, on: 0, part: 0, fine: 4096, wider: 4096, // fine and wider: how near the lines are seen, and how much broader they are for it, 4096 to one
   
    seed: Math.floor(Math.random() * 4294967296) >>> 0, clock: 0, way: 0, big: [0, 0], hits: new Int32Array(3).fill(HIT), hard: new Int32Array(3), last: 0, calm: HIT,
    late: new Int32Array(PIECES), half: new Uint8Array(PIECES), need: new Int32Array(PIECES), // when a piece turns, whether it starts a quarter round, and how far up K1 its sheet falls apart
    turn: new Int32Array(PIECES), open: new Int32Array(PIECES), cut: new Int32Array(PIECES), tip: new Int32Array(PIECES), // where it is in its turn, how far it is a piece of its own, and how far back it tips
    ink: [new Uint8Array(256), new Uint8Array(256), new Uint8Array(256)],
    swirl: new Int32Array(513), wc: new Int32Array(513), ws: new Int32Array(513), tw: -1,
    near: new Int32Array(3330), lean: new Int32Array(3330), bow: new Int32Array(513),
    far: new Uint8Array(32 * 64), aside: new Int32Array(160), shade: new Int32Array(160),
  };
  s.clock = deal(s, 65536) * 1024, s.way = deal(s, 65536) * 256;
  for (let l = 1; l < SIZES; l++) for (let i = 0, n = 2 << (2 * l); i < n; i++) s.late[BASE[l] + i] = deal(s, STRAY[l]) + min(l, 2) * 24000;
  s.big[0] = deal(s, 65536) * 512, s.big[1] = (s.big[0] + 7000000 + deal(s, 65536) * 40) & 0x1ffffff;
  const PAIR = [3, 5, 9, 6, 10, 12]; // two of the four pieces of a sheet start a quarter round, so that it is seen to fall apart
  for (let l = 1; l < 3; l++) for (let j = 0, n = 1 << l; j < n; j++) for (let i = 0; i < n >> 1; i++) {
    const p = PAIR[deal(s, 6)];
    for (let q = 0; q < 4; q++) s.half[BASE[l] + (j * 2 + (q >> 1)) * n + i * 2 + (q & 1)] = (p >> q) & 1;
  }
  // K1 takes the sheets apart one after another. need is how far up it a sheet begins to, 65536 to its whole way. The pattern opens at 21845
  const first = deal(s, 2), own = mix(s, 4), other = mix(s, 4);
  s.need[first] = 0, s.need[1 - first] = 21845;
  for (let q = 0; q < 8; q++) {
    const sheet = q < 4 ? first : 1 - first, at = q < 4 ? own[q] : other[q - 4], n = (sheet * 2 + (at >> 1)) * 2 + (at & 1), four = mix(s, 4);
    s.need[BASE[1] + n] = ORDER[q];
    for (let i = 0; i < 4; i++) {
      const p = BASE[2] + ((n >> 1) * 2 + (four[i] >> 1)) * 4 + (n & 1) * 2 + (four[i] & 1);
      s.need[p] = 23500 + q * 2050 + i * 350;
      if (q) s.half[p] = 0;
    }
  }
  for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) {
    const a = INK[i >> 6][c], b = INK[((i >> 6) + 1) & 3][c];
    s.ink[c][i] = a + (((b - a) * (i & 63)) >> 6);
  }
  for (let i = 0; i < 3330; i++) { // for the rings: how far it is to the middle of them, and what to divide by it
    const q = root(i * 16 * 4096);
    s.near[i] = div(4096 * 4096, 4096 + q), s.lean[i] = div(4096 * 4096, max(q, 257));
  }
  for (let i = 0, a = 0; i <= 256; i++) { // the angle a sine belongs to, 65536 to a turn
    while (a < 16384 && sine(a) < i * 64) a += 8;
    s.bow[256 + i] = a, s.bow[256 - i] = -a;
  }
  for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) s.far[y * 32 + x] = root((2 * x + 1) * (2 * x + 1) + (2 * y + 1) * (2 * y + 1));
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = Math.imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return (((h >>> 8) & 65535) * n) >>> 16;
}
function mix(s, n) { // the numbers below n in any order
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = deal(s, i + 1), v = a[i]; a[i] = a[j], a[j] = v; }
  return a;
}
function root(v) { // the whole part of a square root
  let r = 0;
  for (let b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const soft = (u) => (((u * u) >> 14) * (49152 - 2 * u)) >> 14; // sets off and comes to rest gently, 16384 to one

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
  const rest = s.k[0] - s.fall, by = s.on ? div(rest * t, t + 80) : rest;
  s.fall += by || rest, s.on = 1; // K1 moves whole sheets, so it comes to rest gently as well
  s.clock = (s.clock + BEAT * t) & 0x3ffffff, s.way = (s.way + DRIFT * t) & 0xffffff;
  // every piece rests, turns a quarter, rests and turns back. The turns run over the panel as a front
  const k3 = s.k[2] >> 2, fold = (((k3 * (24576 - (k3 >> 1))) >> 14) * FAR) >> 14;
  for (let i = 0; i < BASE[3]; i++) {
    const w = clip(((s.fall - s.need[i]) * (s.need[i] ? 40 : 48)) >> 6, 0, 16384);
    s.cut[i] = (((w * (32768 - w)) >> 14) * 5 + soft(w) * 11) >> 4; // the seam opens in the first click and the piece lies down gently
  }
  for (let i = 0; i < 2; i++) if (!s.cut[i] || (((s.big[i] >> 8) & 65535) * QUICK[0]) >> 10 < 65536) s.big[i] = (s.big[i] + BEAT * t) & 0x1ffffff; // a big sheet that is cut turns no more once it has come to rest
  for (let l = 0; l < SIZES; l++) {
    const way = (s.way >> 8) + min(l, 2) * 20861, c = sine((way + 16384) & 65535), d = sine(way & 65535), n = 1 << l, z = 64 >> l;
    for (let j = 0, i = BASE[l]; j < 2 * n; j++) for (let x = 0; x < n; x++, i++) {
      const q = !l ? s.big[i] >> 8 : ((s.clock >> 8) + s.late[i] + ((((c * (x * z + (z >> 1) - 32) + d * (j * z + (z >> 1) - 64)) >> 6) * (l > 1 ? 1500 : 819)) >> 8)) & 262143;
      let u = soft(min(65536, ((q & 65535) * QUICK[l]) >> 10) >> 2);
      if (((q >> 16) ^ (l < 3 ? s.half[i] : 0)) & 1) u = 16384 - u;
      const w = l ? s.cut[BASE[l - 1] + (j >> 1) * (n >> 1) + (x >> 1)] : 16384;
      const on = (w * (16384 - (l && l < 3 ? s.cut[i] : 0))) >> 14; // how much of the turning is left to this piece, between the one it was cut from and the ones it is cut into
      s.open[i] = w, s.turn[i] = ((j >> l ? u : -u) * on) >> 14;
      s.tip[i] = l < 3 ? (((((u * (16384 - u)) >> 12) * (l > 1 ? BACK >> 1 : BACK)) >> 14) * on) >> 14 : 0; // a piece at rest stays flat while it is cut
    }
  }
  s.fold = fold;
  const low = clip(21845 - s.fall, 0, 21845) * 3 >> 4; // below where K1 opens the lines are seen from nearer, and at the bottom they are twice as broad and lie twice as far apart
  s.fine = 4096 - ((low * (20480 - low)) >> 15), s.wider = div(4096 * 4096, s.fine);
  const k2 = s.k[1] - 32768, b = abs(k2) >> 3;
  s.round = k2 < 0, s.bend = (b * ((s.round ? 6144 : 5400) - (b >> 1))) >> 12;
  const k4 = s.k[3] >> 2, tw = (WHIRL * (k4 + ((k4 * (16384 - k4)) >> 14))) >> 14;
  if (tw !== s.tw) { // how far the lines are twisted, by how far from the middle of the sheet they are
    s.tw = tw;
    for (let i = 0; i <= 512; i++) {
      const u = 512 - i, a = (tw * ((u * u) >> 4)) >> 14;
      s.swirl[i] = a, s.wc[i] = sine((a + 16384) & 65535), s.ws[i] = sine(a & 65535);
    }
  }
  // a tap. It runs out from the middle and pushes the lines aside as it goes by. The sooner it is tapped again the less the next one does, so quick taps do not flicker
  if (input && input.btnPressed && input.btnPressed[3]) s.hits[s.last] = 0, s.hard[s.last] = min(16384, 1600 + s.calm * 12), s.calm = 0, s.last = (s.last + 1) % 3;
  s.calm = min(HIT, s.calm + t);
  s.ring = 0;
  for (let i = 0; i < 160; i++) s.aside[i] = 0;
  for (let n = 0; n < 3; n++) {
    if (s.hits[n] >= HIT) continue;
    s.hits[n] += t;
    const at = (s.hits[n] * RUN * 10) >> 10, up = min(16384, s.hits[n] * 72), off = (clip((HIT - s.hits[n]) * 32, 0, 16384) * s.hard[n]) >> 14;
    s.ring = 1;
    for (let i = 0; i < 160; i++) {
      const u = BROAD - abs(i - at + 26);
      if (u <= 0) continue;
      const a = (((soft(div(u * 16384, BROAD)) * up) >> 14) * off) >> 14;
      s.aside[i] = max(s.aside[i], a);
    }
  }
  if (s.ring) for (let i = 0; i < 160; i++) s.shade[i] = (s.aside[i] * 9000) >> 14, s.aside[i] = div(s.aside[i] * PUSH, 4 * max(i, 26)); // for a half LED away from the middle, 4096 to one
}

export function draw(display, params) {
  const s = params.st, { ink, bend, round, tw, swirl, wc, ws, near, lean, bow, fine, wider } = s;
  const wide = div(4096 * 4096, root(4096 * 4096 + bend * bend)), crook = (bend * (8192 + ((2848 * (4096 - bend)) >> 12))) >> 12; // a folded line lies on a slope, so it is measured across it. crook is how far it turns at the fold
  const mul = (a, b) => Math.floor((a * b) / 16384);
  for (let cj = 0; cj < 16; cj++) for (let ci = 0; ci < 8; ci++) {
    // Where the lines of this piece come from. It is seen turned and tipped back in the sheet it was cut from, and that in the one before. m is across, down and the distance, for half an LED to the right, for half an LED down, and in the middle of the piece
    const id = [(cj >> 3), BASE[1] + (cj >> 2) * 2 + (ci >> 2), BASE[2] + (cj >> 1) * 4 + (ci >> 1), BASE[3] + cj * 8 + ci];
    const m = [[8192, 0, 0], [0, 8192, 0], [0, 0, 16384]];
    let a = 0, rest = s.turn[id[0]] + s.turn[id[1]] + s.turn[id[2]] + s.turn[id[3]], own = 16384, flat = true;
    for (let l = 3; l >= 0; l--) {
      const i = id[l], w = s.open[i], turn = s.turn[i];
      if (w) {
        rest -= turn;
        const back = mul(16384 - (s.tip[i] >> 1), mul(s.fold, mul(own, w))), tip = s.tip[i] + back;
        own = mul(own, 16384 - w);
        if (turn) {
          const c = sine((turn + 16384) & 65535), d = sine(turn & 65535);
          for (let n = 0; n < 3; n++) { const x = m[0][n], y = m[1][n]; m[0][n] = mul(x, c) + mul(y, d), m[1][n] = mul(y, c) - mul(x, d); }
          a += turn;
        }
        if (tip) {
          const c = sine((rest + 16384) & 65535), d = sine(rest & 65535), by = ((ci >> (3 - l)) ^ (cj >> (3 - l))) & 1 ? ASIDE >> l : -(ASIDE >> l);
          flat = false;
          for (let n = 0; n < 3; n++) {
            const e = (mul(mul(m[0][n], c) + mul(m[1][n], d), tip) >> (5 - l)) - ((mul(m[2][n], back) * 3) >> 3);
            m[0][n] += by * mul(e, d), m[1][n] -= by * mul(e, c), m[2][n] += e;
          }
        }
      }
      if (l) { // from the middle of this piece to the middle of the sheet it was cut from
        const z = 32 >> l, ox = (ci >> (3 - l)) & 1 ? z : -z, oy = (cj >> (3 - l)) & 1 ? z : -z;
        for (let n = 0; n < 3; n++) m[0][n] += ox * m[2][n], m[1][n] += oy * m[2][n];
      }
    }
    const [[xa, xb, xc], [ya, yb, yc], [da, db, dc]] = m, at = [0, 0, 0, 0, 0, 0];
    for (let y = 0; y < 8; y++) {
      const v = (2 * y - 7) * 16, py = cj * 8 + y;
      for (let n = 0; n < 2; n++) { // across, down and the distance, at the first LED of the row and at the one after the last. 256 to an LED
        const u = 256 * n - 112;
        at[n] = (((xa * u + xb * v) >> 4) + xc) >> 6, at[n + 2] = (((ya * u + yb * v) >> 4) + yc) >> 6, at[n + 4] = ((da * u + db * v) >> 4) + dc;
      }
      const steep = abs(at[5] - at[4]) * 4 > min(at[4], at[5]); // the row runs far back, so every LED divides by its own distance. If not the two ends do, and it goes straight between them
      let r = 2048, sharp = (((at[4] + at[5]) >> 1) * wider) >> 16;
      if (!flat && !steep) for (let n = 0; n < 2; n++) r = div(1 << 25, max(at[n + 4], 1638)), at[n] = (at[n] * r) >> 11, at[n + 2] = (at[n + 2] * r) >> 11;
      for (let x = 0; x < 8; x++) {
        const px = ci * 8 + x, d = (at[4] * 8 + (at[5] - at[4]) * x) >> 3, lit = min(((d - 1638) * 666) >> 14, 256);
        if (lit <= 0) { display.setPixel(px, py, 0, 0, 0); continue; }
        let way = a, X = (at[0] * 8 + (at[1] - at[0]) * x) >> 3, Y = (at[2] * 8 + (at[3] - at[2]) * x) >> 3, g = 4096;
        if (!flat && steep) r = div(1 << 25, d), X = (X * r) >> 11, Y = (Y * r) >> 11, sharp = (d * wider) >> 16;
        if (s.ring) {
          const gx = 2 * px - 63, gy = 2 * py - 127, i = s.far[(abs(gy) >> 1) * 32 + (abs(gx) >> 1)], f = s.aside[i], pu = -((gy * f) >> 8), pv = (gx * f) >> 8;
          X += (((xa * pu + xb * pv) >> 10) * r) >> 11, Y += (((ya * pu + yb * pv) >> 10) * r) >> 11, way += s.shade[i];
        }
        if (tw) { // K4
          const i = ((X >> 4) * (X >> 4) + (Y >> 4) * (Y >> 4)) >> 9;
          if (i < 512) { const c = wc[i], e = ws[i], x0 = X; X = (X * c + Y * e) >> 14, Y = (Y * c - x0 * e) >> 14, way += swirl[i]; }
        }
        if (bend && round) { // K2 down
          const mx = ((X + 21504) & 32767) - 16384, my = ((Y + 16384) & 32767) - 16384, n = 2 * my - ((((mx * mx + my * my) >> 11) * bend) >> 14), q = clip((4104 - ((n * bend) >> 13)) >> 4, 0, 3328);
          Y = (n * near[q]) >> 12;
          way += bow[clip((((((mx * bend) >> 13) * lean[q]) >> 12) + 4096) >> 4, 0, 512)];
        } else if (bend) { // K2 up
          const mx = ((X + 4096) & 16383) - 8192;
          Y += (bend * abs(mx)) >> 12, g = wide, way += mx > 0 ? -crook : crook;
        }
        const off = (abs((((Y * fine) >> 12) & 2047) - 1024) * g) >> 12; // how far it is to the middle of the nearest line
        const on = (clip((((THICK - off) * sharp) >> 10) + 128, 0, 256) * lit) >> 8, c = (way >> 7) & 255;
        display.setPixel(px, py, (ink[0][c] * on) >> 8, (ink[1][c] * on) >> 8, (ink[2][c] * on) >> 8);
      }
    }
  }
}
