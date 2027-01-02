// ===== Patternflow pattern =====
// Title:   Fixed Point
// Family:  fixed-point
// Idea:    One sheet of scattered points is laid on itself two dozen times,
//          each time turned a little further and swollen a little more than
//          the one below. Nobody drew a line. But a point and its own copies
//          fall in a row, the eye ties them together, and the noise combs
//          itself into strokes that wind round two places where the sheets
//          never leave each other. Close to those a stroke is an ivory hair.
//          Further out the sheets slip more, and it gets broad and deep in
//          colour: rose when they are wound to the left, blue when they are
//          wound to the right. The sheets hang on a spring that would rather
//          be wound than not, and something keeps shaking it. So now and then
//          they swing back, for a moment they all lie true and there is
//          nothing but the points, and then everything winds up again, as
//          often as not the other way.
//          (The dot patterns of Leon Glass, 1969, on a Moebius map, and the
//          turning is a Duffing oscillator. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 833, sheet 835
// Round:   835
// ===============================
// @matrix 64x128
// @knobs Again=-1..1, Weight=1.5..4, Pair=-1..1, Turn=-1..1
// Buttons: K4 tap plucks the strokes. In the frame it is pressed they begin to glow and to swing open, round the eye first, and a quarter of a second later they run almost straight out of it and are all ivory. Then they spring back, and half a second after the tap they wind the way they were. Tapped again and again they only quiver.
//
// Knob 1: Again. How many times the sheet is laid on itself. Down here it is three times and there is nothing but points, a great many of them. On the way up each point grows a tail at both ends until the tails run past each other, the whole pile turns a little further with every sheet, and the longer the strokes get the fewer there are. At the top there are seventy-two sheets and a few long strokes that go from the one eye to the other without a break.
// Knob 2: Weight. How broad a stroke is for how far the sheets have slipped. Down here they are threads in violet, and where the points no longer touch they hang on them like beads. On the way up they turn blue, the beads run together and the strokes heat to ivory from the eye outwards, and at the top there are a few bands, broad as a finger at the rim. The broader they are the fewer there is room for.
// Knob 3: Pair. How near the two eyes are to each other. In the middle, where it opens, they are far apart and the strokes that leave the one arrive at the other. On the way down the second goes off over the edge, the strokes that were tied to it open, and at the bottom everything winds round one eye alone, high up in the panel. On the way up the two draw close together in the middle, the strokes between them curl up tight, and the broad ones run round both.
// Knob 4: Turn. How much of the step from sheet to sheet is turning and how much is swelling, and the whole pile turns back a little against it. Near the bottom it all swells, and the strokes run straight out of the one eye and into the other. At the very bottom they already bend a little the other way. In the middle, where it opens, they wind. At the top it all turns, and they close to rings.

const W = 64, H = 128, N = 256, M = 16, C = 8, B = 10, E = M + 1; // how many points a sheet has, through how many of the sheets a stroke can be drawn, with the middle one, and how many rings there are round the eye, each a little later than the one inside it
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const mul = (a, b, n) => floor((a * b) / n); // what a 64 bit product holds, shifted down
const LOW = [-1, 1.5, -1, -1], HIGH = [1, 4, 1, 1];
const WIDE = 32256, TALL = 48640; // the sheet, 256 to an LED. It is twice as wide as the panel and half as high again
const Q = 16777216; // one, where it has to be fine
const LAID = [3072, 4480, 1792, 9216, -2944]; // how many sheets lie over the middle one and how many under it, 256 to one: so many at the opening, and K1 adds this on the way down, and that at the bottom, and the last two on the way up
const STEP = 1074000, AIM = [9466, -11469, 6918]; // how far a sheet is moved against the one below it as they hang at rest, and how much of that is turning and not swelling, 65536 to a full turn, in the middle of K4 and by how much less and more at its ends
const EYE = [2100, 1500, 4200, 1800], LIES = [7000, -11000, -2200]; // how far the eye swings, 256 to an LED: across, twice, and up and down, twice. And how far below the middle it lies in the middle of K3, and by how much more at either end
const AWAY = [12800, 15200, 5700, 6200]; // where the other eye is: 64 LEDs over how far off it is, 16384 to one, in the middle of K3, and by how much more at its top, how soon it comes in from nowhere at its bottom, 16384 to all at once, and how far it swings round the first, 65536 to a full turn
const PACE = [157220, 252919, 129877, 280262, 88863]; // how fast those five go, 2^32 to a round in a millisecond
const SPRING = [943, 210000, 346000, 615200]; // how fast the sheets' own time goes, 2^20 to a second in a millisecond, what slows them, how hard they are shaken, 2^20 to one, and how fast the shaking goes round
const KICK = 896000, PUSH = 64, REST = 2600; // how hard a tap throws the sheets further apart, 2^20 to as far as they hang from true in a second, and for how many milliseconds, and how long until it has all its strength again
const OPEN = [12500, 2500, 5500, 7000, 5500, 260, 60, 75, 52, 42]; // how far a tap bends the step back from turning to swelling, 16384 to all the way, and how much less far at the top of K1, at the top of K4 and at the bottom of K2, where more strokes sweep over an LED as they swing, and how far at the least. How many milliseconds until it lets go, how soon it gets there and how soon it is back, and how fast it bends at most in one, there and back
const LATE = 10, RINGS = 22, WIND = [3000, -3600]; // how many milliseconds later each ring is than the one inside it, how many of them there are to an LED, 256 to one, and how far K1 and K4 turn everything round the eyes at their ends, 65536 to a full turn
const STREAM = 59, DRIFT = [59, 92]; // how fast the points run up through the sheets, 65536 to one sheet in a millisecond, and how fast the first sheet slides, 65536 to an LED
const DUST = [1100, 340]; // how many points there are at most, 16 to one: so many at the low end of K2, and how many more a quarter of the way up. Halfway it is four times as many more
const BEND = 130000; // how much a piece of a stroke may bend: as long as it is and three times its bow, 64 to an LED, by how far it turns, 256 to a radian
const SMALL = 42, LARGE = 480, BROAD = 144, REACH = 36909875; // half the width of the finest and the broadest stroke, 64 to an LED, from where on it is a broad one, and how far a stroke may swell from its middle, 2^24 to e times as far out
const BARE = 20000, PEARL = 3000, TORN = 2560; // how near to true the points begin to swell, 65536 to as far as the sheets hang from it, and how steeply. And how far it is from one sheet to the next, 64 to an LED, when a stroke is torn there
const INK = [[0, 0, 0, 0, 0, 0, 0], [46, 0x281a12, 0x3c0614, 0x34002c, 0x00123c, 0x08003c, 0x16003a], [128, 0xa08264, 0xc31955, 0xa00a78, 0x0050be, 0x1e14b4, 0x7a0cc8], [204, 0xf2dcb9, 0xff5a87, 0xf03cb4, 0x2896ff, 0x4646ff, 0xa03cff], [255, 0xfffaf0, 0xffd7d7, 0xffc8eb, 0xd7f0ff, 0xc8c8ff, 0xe0c8ff]]; // how bright, and what colour: where the sheets lie close, then where they have slipped some way and where they have slipped far when they are wound to the left, and the same to the right, and last the finest strokes either way

export function setup(params) {
  const s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    px: new Uint16Array(N), py: new Uint16Array(N), 
    er: new Int32Array(B * E), ei: new Int32Array(B * E), gr: new Int32Array(B * E), gi: new Int32Array(B * E), grow: new Int32Array(B * E), lum: new Int32Array(B * E), blur: new Int32Array(B * E), when: new Int32Array(E), along: new Int32Array(E), // one sheet of each that a stroke is drawn through, ring by ring
    bent: new Int32Array(B), tint: new Int32Array(B), heat: new Int32Array(B), past: new Int32Array(64), head: 0, tick: 0, // and how the step was bent, every eight milliseconds
    sx: new Int32Array(M + 1), sy: new Int32Array(M + 1), sr: new Int32Array(M + 1), sf: new Int32Array(M + 1), sh: new Int32Array(M + 1), sg: new Int32Array(M + 1), sb: new Int32Array(M + 1), // where a stroke runs, how broad, how bright, what colour, how far the sheets slip there and how blurred it is
    ph: new Float64Array(5), turn: 0, spin: 0, drive: 0, run: 0, ox: 0, oy: 0, push: 0, left: 0, rest: REST, face: 16384, flex: 0, pull: 0, hold: 0, sway: 0, cool: 0, deep: 0,
    keep: new Int32Array(LARGE / 4 + 1), tone: new Uint32Array(51 * 54), light: new Int32Array(100), wide: new Int32Array(100), dyed: new Int32Array(100), lit: new Uint16Array(W * H),
  };
  for (let i = 0; i < N; i++) { // each point where it is farthest from those before it, so that the first few already lie evenly
    let most = -1, x = 0, y = 0;
    for (let k = 0; k < 8; k++) {
      const u = deal(s, WIDE), v = deal(s, TALL);
      let least = 1 << 30;
      for (let j = 0; j < i && least > most; j++) {
        const a = abs(s.px[j] - u), b = abs(s.py[j] - v), dx = min(a, WIDE - a) >> 2, dy = min(b, TALL - b) >> 2;
        least = min(least, dx * dx + dy * dy);
      }
      if (least > most) most = least, x = u, y = v;
    }
    s.px[i] = x, s.py[i] = y;
  }
  for (let i = 0; i < 5; i++) s.ph[i] = deal(s, 65536) * 65536;
  s.turn = deal(s, 2) ? 943718 : -943718, s.drive = deal(s, 65536) * 65536, s.past.fill(s.face);
  for (let v = 1, j = 1; v < 51; v++) { // the colours, for how bright it is, which way it is wound and how far the sheets have slipped
    const i = ((v * 4 + 2) * 19) >> 4;
    while (i > INK[j][0]) j++;
    const a = INK[j - 1], b = INK[j], f = div((i - a[0]) * 256, b[0] - a[0]), near = mix(a[1], b[1], f);
    for (let n = 0; n < 54; n++) {
      const k = n < 27 ? 2 : 4, m = n % 27, h = div(m * 64, 5), mid = mix(a[k], b[k], f), wide = mix(a[k + 1], b[k + 1], f);
      s.tone[v * 54 + n] = m > 20 ? mix(wide, mix(a[6], b[6], f), div((m - 20) * 256, 6)) : h < 128 ? mix(near, mid, h * 2) : mix(mid, wide, h * 2 - 256);
    }
  }
  for (let i = SMALL >> 2; i <= LARGE / 4; i++) { // how many of the points there is room for when they are this big, 16 to one
    s.keep[i] = min(div(6055526 + i * 130000, i * i * 16), 32000);
  }
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}
function sine(p) { // 65536 to a full turn, 16384 to one
  const half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const v = min((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}
function far(x, y) { // how long the way x, y is, to one in seventy
  const a = max(abs(x), abs(y)), b = min(abs(x), abs(y));
  return a ? a + ((div(b * b, a) * 106) >> 8) : 0;
}

function wave(s, i) { return sine(floor(s.ph[i] / 65536)); }

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [], at = s.at;
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  const was = at[3], had = at[2];
  for (let i = 0; i < 4; i++) {
    const to = floor(clip(knob[i] ?? [0, 2, 0, 0.06][i], LOW[i], HIGH[i]) * 65536 + 0.5), d = to - at[i];
    at[i] = !s.on || abs(d) < 128 ? to : at[i] + div(d * ms, ms + 40);
  }
  if (s.on && ms) s.sway += div((min(div(abs(at[3] - was) * 3 + abs(at[2] - had) * clip((131072 - at[1]) >> 8, 0, 24), ms), 4096) - s.sway) * ms, ms + 60); // how fast K4 is being turned, 256 to a radian in a second, and K3 when the strokes are fine
  s.on = 1;
  for (let i = 0; i < 5; i++) s.ph[i] = (s.ph[i] + PACE[i] * ms) % 4294967296;
  s.rest = min(s.rest + ms, REST);
  if (input && input.btnPressed && input.btnPressed[3]) s.pull = s.flex + div((max(OPEN[0] - mul(max(at[0], 0), OPEN[1], 65536) - mul(max(at[3], 0), OPEN[2], 65536) - mul(max(131072 - at[1], 0), OPEN[3], 65536), OPEN[4]) - s.flex) * s.rest, REST), s.hold = OPEN[5], s.push = div(KICK / PUSH * s.rest, REST) * (s.turn < 0 ? -1 : 1), s.left = PUSH, s.rest = 0;
  for (let left = ms; left > 0; left -= 8) { // there are two places where they hang at rest, one wound to the left and one to the right
    const some = min(left, 8), x = s.turn, on = min(s.left, some);
    s.drive = (s.drive + SPRING[3] * some) % 4294967296;
    const pull = x - mul(mul(x, x, 1048576), x, 1048576) - mul(s.spin, SPRING[1], 1048576) + mul(sine(floor(s.drive / 65536)), SPRING[2], 16384);
    s.spin = clip(s.spin + mul(pull, some * SPRING[0], 1048576) + s.push * on, -2621440, 2621440), s.left -= on;
    s.turn = clip(s.turn + mul(s.spin, some * SPRING[0], 1048576), -1835008, 1835008), s.tick += some;
    const d = (s.hold > 0 ? s.pull : 0) - s.flex;
    s.flex += s.hold > 0 ? min(div(d * some, OPEN[6]), OPEN[8] * some) : abs(d) < 64 ? d : max(div(d * some, OPEN[7]), -OPEN[9] * some), s.hold = max(s.hold - some, 0), s.face = 16384 - s.flex;
    if (s.tick >= 8) s.tick -= 8, s.head = (s.head + 1) & 63, s.past[s.head] = s.face;
  }
  s.run = (s.run + STREAM * ms) & 65535;
  s.ox = (s.ox + DRIFT[0] * ms) % (WIDE * 256), s.oy = (s.oy + DRIFT[1] * ms) % (TALL * 256);
}

function place(s, x, y, k, j) { // where a point lies on the sheet that k was worked out for
  const vx = 2048 + ((s.gr[j] * x - s.gi[j] * y) >> 14), vy = (s.gr[j] * y + s.gi[j] * x) >> 14, under = max(floor((vx * vx + vy * vy) / 512), 64);
  const ux = (s.er[j] * x - s.ei[j] * y) >> 14, uy = (s.er[j] * y + s.ei[j] * x) >> 14, over = s.over = div(2147483647, under);
  s.sx[k] = clip(mul(ux * vx + uy * vy, over, 268435456) + s.ax, -16000, 16000), s.sy[k] = clip(mul(uy * vx - ux * vy, over, 268435456) + s.ay, -16000, 20000); // 64 to an LED
}
function width(s, k, j, i, slip, edge, slim, tint, heat) { // how broad it is there, how bright and what colour. It is not there at all when there is no room
  const gap = s.sg[k] = min(mul(slip * min(s.over, 1048576), s.grow[j], 4294967296), 65536), broad = clip((gap * s.fat) >> 6, slim, LARGE * 16 - 1), at = broad >> 6, full = ((s.keep[at] + (((s.keep[at + 1] - s.keep[at]) * (broad & 63)) >> 6)) * s.share) >> 8; // the map shrinks what it carries by as much as it shrinks the step
  const room = min(full, s.most) - i * 16;
  s.sr[k] = broad >> 4, s.sb[k] = s.blur[j];
  s.sh[k] = ((((min(s.cool + ((gap * 14) >> 8), 208) >> 1) + s.deep) * heat) >> 8) + tint;
  s.sf[k] = room <= 0 ? 0 : (((s.lum[j] * min(div(room * 1024, full), 256)) >> 8) * ((edge * clip((20000 - gap) >> 5, 0, 256)) >> 8)) >> 8;
  return room > 0;
}
function spot(s, k) { // a round point of light. Where two meet the brighter is seen
  const X = s.sx[k], Y = s.sy[k], full = (s.sf[k] * 200) >> 8, hue = s.sh[k], out = s.sr[k] + 32, rim = div(8192, s.sr[k]), lit = s.lit;
  const x0 = max((X - out + 63) >> 6, 0), x1 = min((X + out) >> 6, W - 1), y0 = max((Y - out + 63) >> 6, 0), y1 = min((Y + out) >> 6, H - 1);
  for (let y = y0; y <= y1; y++) {
    const dy = y * 64 - Y, rest = out * out - dy * dy;
    for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
      const dx = x * 64 - X, d = rest - dx * dx;
      if (d <= 0) continue;
      const v = ((min((d * rim) >> 12, 256) * full) >> 8) * 256 + hue;
      if (v > lit[o]) lit[o] = v;
    }
  }
}
function stretch(s, k, n) { // the stroke from sheet k to sheet n, LED by LED along the way it mostly goes. It gets broader, brighter and bluer evenly as it does
  const { sx, sy, sr, sf, sh, sg, lit } = s, ax = sx[k], ay = sy[k], ex = sx[n] - ax, ey = sy[n] - ay, out = max(sr[k], sr[n]) + 32;
  if (!(sf[k] | sf[n]) || max(ax, ax + ex) < -out || min(ax, ax + ex) > W * 64 + out || max(ay, ay + ey) < -out || min(ay, ay + ey) > H * 64 + out) return;
  const tall = abs(ey) >= abs(ex), ep = tall ? ey : ex, eq = tall ? ex : ey, ap = tall ? ay : ax, aq = tall ? ax : ay, long = abs(ep), broad = out > BROAD;
  if (long < max(24, out >> 3)) return;
  const over = div(4194304, far(ex, ey)), up = (ep * over) >> 10, uq = (eq * over) >> 10, on = (out >> 2) + 24, past = broad ? ((out * abs(uq) + on * abs(up)) >> 12) + 1 : min(abs(uq) * 4 > abs(up) * 3 ? (out * 3) >> 2 : 32, long >> 1); // which way it runs, 4096 to one. And it runs on past its ends, for it bends there and the next may go by columns and this by rows
  const p0 = max((min(ap, ap + ep) - past + 63) >> 6, 0), p1 = min((max(ap, ap + ep) + past) >> 6, (tall ? H : W) - 1), edge = (tall ? W : H) - 1;
  const slope = div(eq * 4096, ep), half = div(out * 4096, abs(up)) + 1, dt = div(ep < 0 ? -1048576 : 1048576, long), dc = up * 64, step = tall ? 1 : W, rim = div(16384, sr[k] + sr[n]);
  const wr = sr[n] - sr[k], wf = sf[n] - sf[k], from = s.along[k], wa = s.along[n] - from, wh = sh[n] - sh[k];
  const rel = div((sr[k] + sr[n]) * 2048, sg[k] + sg[n] + 1), lift = clip((rel - 110) * 4, 0, 256), soft = min(rel, 400) + min(div(98304, sg[k] + sg[n] + 1), 400), fall = div(16777216, soft * soft), dim = max(96, lift), blur = (s.sb[k] + s.sb[n]) >> 1, wt = (s.when[n] - s.when[k]) >> 8; // how long a point is for how far it is to the next one, 256 to as long. Where they do not touch they are seen one by one
  if (broad) { // here it can be seen that the light does not change by rows but straight across the stroke. So it is worked out first, step by step from the one end to the other
    const ends = min((on * over) >> 6, 16384), fine = lift < 256 ? (wt < 640 ? 11 : 10) : long > 4096 ? 11 : long > 2048 ? 12 : 13, all = (65536 + ends * 2) >> fine, dg = mul(uq * 64, over, 262144), { light, wide, dyed } = s;
    for (let i = 0; i <= all; i++) {
      const t = ((i << fine) + (1 << (fine - 1)) - ends) >> 6, some = clip(from + ((wa * t) >> 10), 0, 1024), r = min(sr[k] + 32 + ((wr * t) >> 10), out), z = (((s.when[k] >> 8) + ((wt * t) >> 10)) & 255) - 128, w = max(256 - ((z * z * fall) >> 16), lift);
      light[i] = (((clip(sf[k] + ((wf * t) >> 10), 0, 256) * ((some * (1024 - some) * 25) >> 15)) >> 8) * (lift < 256 ? w + (((dim - w) * blur) >> 8) : 256)) >> 8, wide[i] = r * r, dyed[i] = sh[k] + ((wh * clip(t, 0, 1024)) >> 10);
    }
    for (let p = p0; p <= p1; p++) {
      const dp = p * 64 - ap, c = aq + ((dp * slope) >> 12), l = max((c - half + 63) >> 6, 0), m = min((c + half) >> 6, edge), dq = l * 64 - aq;
      for (let q = l, o = tall ? p * W + l : l * W + p, a = dq * up - dp * uq, g = mul(dp * up + dq * uq, over, 262144) + ends; q <= m; q++, o += step, a += dc, g += dg) {
        const i = g >> fine;
        if (i < 0 || i > all) continue;
        const e = a >> 12;
        lit[o] = max(lit[o], ((min((max(wide[i] - e * e, 0) * rim) >> 12, 256) * light[i]) >> 8) * 256 + dyed[i]);
      }
    }
    return;
  }
  for (let p = p0; p <= p1; p++) {
    const dp = p * 64 - ap, t = (dp * dt) >> 10, near = clip(t, 0, 1024), some = from + ((wa * t) >> 10);
    let f = ((sf[k] + ((wf * near) >> 10)) * ((some * (1024 - some) * 25) >> 15)) >> 8; // it comes up from nothing at the one end and goes down to nothing at the other
    if (f < 4) continue;
    if (lift < 256) {
      const z = (((s.when[k] >> 8) + ((wt * t) >> 10)) & 255) - 128, w = max(256 - ((z * z * fall) >> 16), lift);
      f = (f * (w + (((dim - w) * blur) >> 8))) >> 8;
    }
    const c = aq + ((dp * slope) >> 12), l = max((c - half + 63) >> 6, 0), m = min((c + half) >> 6, edge), r = sr[k] + 32 + ((wr * t) >> 10), rest = r * r, h = sh[k] + ((wh * near) >> 10), rise = rim * f, dq = l * 64 - aq;
    let o = tall ? p * W + l : l * W + p, a = dq * up - dp * uq;
    for (let q = l; q <= m; q++, o += step, a += dc) {
      const e = a >> 12;
      lit[o] = max(lit[o], min((max(rest - e * e, 0) * rise) >> 20, f) * 256 + h);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { at, lit, sx, sy, sr, sf, tone } = s;
  const k1 = at[0] >> 2, k3 = at[2] >> 2, k4 = at[3] >> 2;
  const k2 = (at[1] >> 8) - ((max(512 - (at[1] >> 8), 0) * 230) >> 8), tilt = k4 < 0 ? mul(-k4, 49152 - k4, 65536) : k4; // below where it opens K2 goes nearly twice as fast, and K4 is fastest at the bottom
  const aim = AIM[0] + ((tilt * AIM[k4 < 0 ? 1 : 2]) >> 14), wind = (k1 * WIND[0] + k4 * WIND[1]) >> 14;
  const side = s.turn < 0 ? -1 : 1, size = mul(abs(s.turn), STEP, 1048576), slim = SMALL * 16 + ((clip(BARE - (abs(s.turn) >> 4), 0, BARE) * PEARL) >> 16); // as they come to lie true the points swell a little, or there would be too little light left
  const haste = min(div((abs(s.spin) >> 8) * 230, max(abs(s.turn) >> 8, 64)), 65535); // how fast the pile is winding, 256 to as much again in a second
  let reach = 0;
  for (let b = 0; b < B; b++) { // the farther from the eye, the longer ago
    const ago = b * LATE - s.tick, i = s.head - (max(ago, 0) >> 3), f = ago & 7, one = s.past[i & 63], two = s.past[(i - 1) & 63], face = ago < 0 ? s.face : one + (((two - one) * f) >> 3);
    s.bent[b] = (aim * face * side) >> 14, s.tint[b] = face * side < 0 ? 0 : 128, s.heat[b] = clip(div(face - 4096, 48), 0, 256), reach = max(reach, mul(size, sine(s.bent[b] + 16384), 16384)); // three quarters of the way back the strokes are all ivory
  }
  const half = min(LAID[0] + ((k1 * LAID[k1 > 0 ? 3 : 1]) >> 14) + ((((k1 * k1) >> 14) * LAID[k1 > 0 ? 4 : 2]) >> 14), div(REACH, (reach >> 8) + 1));
  const fat = s.fat = ((k2 * 82) >> 8) - 38, fine = clip(130 - fat, 0, 20), sway = fine * 2; // how broad a stroke is for how far the sheets have slipped, 128 to where the points touch. And how much of a fine one fades when it runs fast
  s.deep = clip(((max(512 - k2, 0) - 195) * 114) >> 8, 0, 21), s.cool = 48 + min((max(512 - k2, 0) * max(512 - k2, 0) * 172) >> 16, 156); // the finer, the deeper the colour a stroke has from the start
  const few = min(div(786432, half), 640), crowd = 65536 - max(k3, 0);
  s.share = mul((few * (few + 256)) >> 9, crowd, 65536), s.most = mul((DUST[0] + ((k2 * k2 * DUST[1]) >> 16)) * max(few, 128), crowd, 16777216); // the longer they are the fewer there is room for, and the nearer the eyes
  const near = 16384 + min(k3, 0), calm = 20480 - ((abs(k3) * 13) >> 4), ax = (((wave(s, 0) * EYE[0] + wave(s, 1) * EYE[1]) >> 14) * calm) >> 14, ay = LIES[0] + (((k3 < 0 ? 16384 - ((near * (16384 - AWAY[2]) + ((near * near) >> 14) * AWAY[2]) >> 14) : k3) * LIES[k3 < 0 ? 1 : 2]) >> 14) + ((((wave(s, 2) * EYE[2] + wave(s, 3) * EYE[3]) >> 14) * calm) >> 14);
  const lean = (16384 + ((wave(s, 4) * AWAY[3]) >> 14)) & 65535, close = ((((near * AWAY[2] + ((near * near) >> 14) * (16384 - AWAY[2])) >> 14) * AWAY[0]) >> 14) + ((max(k3, 0) * AWAY[1]) >> 14);
  const cx = (sine(lean + 16384) * close) >> 14, cy = -((sine(lean) * close) >> 14); // one over the way from the one eye to the other
  s.ax = 2016 + (ax >> 2), s.ay = 4064 + (ay >> 2);
  const brief = div(BEND, mul(half * 2, size, 16777216) + 64); // as long as this, its bow counted three times, 64 to an LED, a stroke can be drawn in two pieces, four times as long in four
  for (let b = 0; b < B; b++) {
    const swell = mul(size, sine(s.bent[b] + 16384), 16384), spin = mul(mul(size, sine(s.bent[b]), 16384), 10430, 4096), g = mul(swell, half * 32, 65536);
    let more = Q, less = Q, up = Q, down = Q;
    for (let n = 9; n; n--) more = Q + div(mul(more, g, Q), n), less = Q - div(mul(less, g, Q), n);
    for (let k = 0; k <= C; k++) for (let way = k ? -1 : 1; way < 2; way += 2) {
      const t = k * way * half * 32, j = b * E + C + k * way, e = way < 0 ? down : up, turned = mul(spin, t, 268435456) + wind;
      const swept = clip(mul(abs(t), s.sway, 65536) - 200, 0, 256);
      s.blur[j] = max(clip(mul(abs(t), haste, 65536) - 200, 0, 256), swept); // what runs past too fast to follow
      s.lum[j] = (16384 - fine * s.blur[j] - sway * swept) >> 6, s.along[C + k * way] = div((C + k * way) * 1024, M), s.when[C + k * way] = t - s.run + 32768;
      const er = mul(e, sine(turned + 16384), 16384), ei = mul(e, sine(turned), 16384);
      s.er[j] = er >> 13, s.ei[j] = ei >> 13, s.grow[j] = e >> 10;
      s.gr[j] = mul(cx, Q - er, 134217728) + mul(cy, ei, 134217728), s.gi[j] = mul(cy, Q - er, 134217728) - mul(cx, ei, 134217728);
      if (way > 0) up = mul(up, more, Q), down = mul(down, less, Q);
    }
  }
  const ox = s.ox >> 8, oy = s.oy >> 8;
  lit.fill(0);
  for (let i = 0; i < N && i * 16 < s.most; i++) {
    const u = (s.px[i] + ox) % WIDE, v = (s.py[i] + oy) % TALL, edge = min(min(u, WIDE - u, v, TALL - v) >> 3, 256), x = u - WIDE / 2 - ax, y = v - TALL / 2 - ay;
    if (!edge) continue;
    const b = min((far(x, y) * RINGS) >> 16, B - 1), at0 = b * E, tint = s.tint[b], heat = s.heat[b]; // the ring it is in
    const p = 16384 + ((cx * x - cy * y) >> 14), q = (cx * y + cy * x) >> 14, slip = mul(far((x * p - y * q) >> 16, (x * q + y * p) >> 16), size, 2097152); // how far the next sheet slips from under it, 512 to an LED
    const dim = (edge * min((s.most - i * 16) >> 1, 256)) >> 8;
    place(s, x, y, C, at0 + C);
    let room = width(s, C, at0 + C, i, slip, dim, slim, tint, heat);
    const X = sx[C], Y = sy[C], way = mul(s.sg[C] * (half >> 8), s.grow[at0 + M], 131072) + 800; // no stroke gets any farther than this
    if (X < -way || X > W * 64 + way || Y < -way || Y > H * 64 + way) continue;
    place(s, x, y, 0, at0), room = width(s, 0, at0, i, slip, dim, slim, tint, heat) || room;
    place(s, x, y, M, at0 + M), room = width(s, M, at0 + M, i, slip, dim, slim, tint, heat) || room;
    if (!room) continue; // where it is broadest is never at its ends
    const left = min(X, sx[0], sx[M]), right = max(X, sx[0], sx[M]), top = min(Y, sy[0], sy[M]), low = max(Y, sy[0], sy[M]), span = max(right - left, low - top), pad = 600 + (span >> 2);
    if (right < -pad || left > W * 64 + pad || low < -pad || top > H * 64 + pad) continue;
    const bow = span + 3 * max(abs(X * 2 - sx[0] - sx[M]), abs(Y * 2 - sy[0] - sy[M])), hop = bow < brief ? 8 : bow < brief * 4 ? 4 : bow < brief * 16 ? 2 : 1;
    for (let k = hop; k < M; k += hop) if (k !== C) place(s, x, y, k, at0 + k), width(s, k, at0 + k, i, slip, dim, slim, tint, heat);
    if (hop === 1) for (let k = 0, was = 256; k <= M; k++) { // one that comes back from far away has no way across the panel
      const next = k < M ? clip((TORN - max(abs(sx[k + 1] - sx[k]), abs(sy[k + 1] - sy[k]))) >> 2, 0, 256) : 256;
      sf[k] = (sf[k] * min(was, next)) >> 8, was = next;
    }
    if (sf[C] && span < sr[C] * 8) spot(s, C);
    for (let k = 0; k < M; k += hop) stretch(s, k, k + hop);
  }
  for (let o = 0; o < W * H; o++) {
    if (lit[o] < 1024) continue; // dark, and the panel already is
    const c = tone[(lit[o] >> 10) * 54 + (lit[o] & 128 ? 27 : 0) + (max((lit[o] & 127) - 22, 0) >> 2)];
    display.setPixel(o & 63, o >> 6, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
