// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  bands
// Idea:    Two great strokes of light lean past each other in the dark. Each is the lit side of a ring far larger than the panel, with its middle out past a corner, one at the upper left and one at the lower right, so the rest of it stays under the dark. A light goes to and fro along each. The stroke is sharp on its outer edge, goes out softly inwards, and thins to nothing at its tail. The two lean and drift as one, so the place where they pass wanders up and down the panel and they never cross. Colour runs along them from teal through blue and purple to coral, two neighbours at a time, and slides slowly. One keeps to the warm end of it and the other to the cold.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713; new colours and knobs, 26 December
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Width=-1..1, Arcs=1..5, Curl=-1..1, Tint=-1..1
// Knob 1: Width. How broad the strokes are. At -1 a thread, at 1 a wide glow that fills most of the ring.
// Knob 2: Arcs. How many, from one to five, and it opens on two. One by itself stands nearer the middle and is broader; the rest join on either side and all get a little slimmer.
// Knob 3: Curl. How tightly they curl. At -1 nearly straight, at 0 great open arcs, at 1 small closed rings.
// Knob 4: Tint. From cold to hot. At -1 jade to blue, in the middle teal to coral, at 1 crimson to gold.
// Buttons: K1 tap sends the light once round every ring, and it comes back to its place.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 5; // how many strokes there can be
const GO = [1150000, 3000000, 1590000]; // how far each slow angle of a stroke turns in a tick, 2^32 to a turn: the colour, how it slides along, and how it keeps off the others
const ALL = [2800000, 1690000, 650000, 3100000, 2060000, 900000]; // and those they share: the light along them in two, how they lean, how they drift across and down, and the colour
const OPEN = [212, 34, 28, 180, 119, 81, 1, 205, 134, 107, 34, 187, 213, 120, 240], BEGIN = [112, 66, 230, 24, 200, 215]; // where each one opens, 256 to a turn
const RX = 48, RY = 66; // a ring from its middle to its edge, across and along, LEDs
const LEAN = 3129, NOD = 3650; // how far the rings lean, 65536 to a turn, and how far that goes to and fro
const SIDE = [9388, 41722, 41722, 9388, 9388]; // which way each one faces, the same: towards the panel
const AWAY = [-1, 1, 1, -1, -1]; // and on which side of the panel its middle is
const HUE = [609, 159, 270, 490, 310]; // where the colour of each is on its way from teal to coral, 768 to all of it, and the first two always keep a third of it apart
const SWING = 7700, SWAY = 3129; // how far the light goes to and fro along it, in each of its two angles, and it is in the middle of one while it is at the end of the next
const CURL = [900, 460, 256, 150, 86]; // by the third knob, five stops: how large the rings are, 256ths
const HOME = [ // and where the middle of each one is, LEDs
  [[-100, -86], [160, 208], [176, 218], [-113, -95], [-126, -104]],
  [[-32, -20], [96, 144], [110, 153], [-45, -29], [-58, -38]],
  [[4, 14], [62, 112], [75, 121], [-9, 5], [-22, -4]],
  [[13, 32], [49, 97], [62, 62], [0, 72], [-8, 14]],
  [[22, 34], [41, 94], [46, 22], [15, 74], [48, 58]],
];
const CLOSED = [0, 0, 0, 100, 330]; // and the light that goes all the way round it, 1024 to all of it
const SLIM = [300, 280, 256, 200, 150]; // and how broad a stroke is beside the open one, 256ths
const TURN = [0, 0, 0, 500000, 1300000]; // and how fast the light goes round, 2^32 to a turn in a tick
const WIDE = [170, 560, 1440, 2150, 3300]; // by the first knob, five stops: how broad a stroke is, 64ths of an LED
const GLOW = [440, 300, 256, 240, 206]; // and how bright, 256ths
const ROOM = [300, 256, 196, 150, 118]; // by the second knob, one to five strokes: how broad they are, 256ths, and how large when they are rings
const LONE = [15, 10]; // and how far one by itself moves in, LEDs
const ROUND = [0, 0, 0, 256, 256]; // by the third knob again: how far the colour goes round and comes back, and not on past the far side
const TINTS = [ // by the last knob, nine stops: from one end of a stroke to the other in four steps, and in each from the dark to the light
  [[0x000000, 0x073a3a, 0x14705c, 0x23a47c, 0x3fcf96, 0x8ae8b8], [0x000000, 0x07284a, 0x145c8c, 0x2399b4, 0x3fcac0, 0x8ae6d2], [0x000000, 0x0c2050, 0x1c4a98, 0x2f7cc8, 0x4aa4dc, 0x86c8ec], [0x000000, 0x1a1460, 0x33339e, 0x4a55c6, 0x5f7edc, 0x86aeea]],
  [[0x000000, 0x07373e, 0x147771, 0x23a88f, 0x3fcea1, 0x8ae8bf], [0x000000, 0x0a2250, 0x1b5090, 0x2c85b9, 0x47bcce, 0x89e7e6], [0x000000, 0x0c1250, 0x1e2d98, 0x334bc2, 0x4f67d6, 0x8692ea], [0x000000, 0x32115a, 0x61319f, 0x854ccb, 0x945fe0, 0xa984ed]],
  [[0x000000, 0x073342, 0x14747e, 0x23aca4, 0x3fccab, 0x8ae7c5], [0x000000, 0x0d1c55, 0x234595, 0x3673bd, 0x4ea6d3, 0x88d6e8], [0x000000, 0x140c51, 0x2e2097, 0x4c36bc, 0x7353d0, 0xae87e7], [0x000000, 0x470f54, 0x922fa0, 0xcc4fcf, 0xe45fda, 0xf082e4]],
  [[0x000000, 0x072e46, 0x146985, 0x23a7b0, 0x3fcbb6, 0x8ae6cc], [0x000000, 0x10155a, 0x2b3b9a, 0x4063c2, 0x5791d8, 0x87c2e9], [0x000000, 0x220c52, 0x4d2296, 0x7739b6, 0xa757ca, 0xde87e4], [0x000000, 0x4e0c42, 0xa12c7d, 0xd35191, 0xe85e83, 0xf38090]],
  [[0x000000, 0x07284a, 0x145c8c, 0x2399b4, 0x3fcac0, 0x8ae6d2], [0x000000, 0x1a1460, 0x33339e, 0x4a55c6, 0x5f7edc, 0x86aeea], [0x000000, 0x300c52, 0x6a2496, 0x9c3cb0, 0xc45ab6, 0xe287b8], [0x000000, 0x480a26, 0xa22a48, 0xd85a54, 0xec965e, 0xf6c87e]],
  [[0x000000, 0x081148, 0x17288b, 0x294bb7, 0x467bce, 0x8bb6e8], [0x000000, 0x32115a, 0x5f2e9e, 0x7c47ca, 0x8a5edf, 0x9e84ec], [0x000000, 0x440d50, 0x95269b, 0xbb3da5, 0xce5897, 0xe7829c], [0x000000, 0x490c21, 0xa42939, 0xd9644d, 0xec9e5a, 0xf6cd7e]],
  [[0x000000, 0x150945, 0x3b1a89, 0x5d2eba, 0x744dd3, 0xa78beb], [0x000000, 0x470f54, 0x90299f, 0xc143cd, 0xd85de2, 0xe481ef], [0x000000, 0x4e0d45, 0x9f287c, 0xc63f7e, 0xd95670, 0xec7f7c], [0x000000, 0x4a0f1c, 0xa7282a, 0xda6f46, 0xeca655, 0xf6d17f]],
  [[0x000000, 0x280942, 0x6c1c88, 0xb034bd, 0xd454d8, 0xee8ce9], [0x000000, 0x4e0c42, 0xa0237a, 0xd04095, 0xe55b9f, 0xf27fb2], [0x000000, 0x4c0e30, 0xa32a57, 0xd13f51, 0xe46753, 0xf19d76], [0x000000, 0x4b1118, 0xaa3527, 0xdb7d3f, 0xecaf51, 0xf6d680]],
  [[0x000000, 0x3a0a40, 0x861f72, 0xc03a80, 0xdc5c88, 0xf08ca0], [0x000000, 0x480a26, 0xa01e40, 0xd43c4a, 0xe8685a, 0xf4947c], [0x000000, 0x4a0e1c, 0xa82c30, 0xdc6440, 0xee9a50, 0xf6c070], [0x000000, 0x4c1414, 0xac4426, 0xdc8c38, 0xecb84c, 0xf6da80]],
];
const STOPS = [0, 31, 87, 148, 204, 255]; // how much light each of those is at

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mix = (a, b, t) => a + mul(b - a, t);
const m24 = (a, b) => Math.floor((a * b) / 16777216);
const root = (v) => Math.floor(Math.sqrt(v));
const div = (a, b) => Math.trunc(a / b);
// two colours, t in 256ths
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
// tables, all in whole numbers, so both sides build the same ones
const SIN = new Int32Array(1025), DIST = new Int32Array(1200), NIGH = new Int32Array(1200), LIT = new Int32Array(1025), ALONG = new Int32Array(1025), FADE = new Int32Array(257), HEART = new Int32Array(80);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
for (let i = 0; i < 1200; i++) DIST[i] = root((4 * i + 2) * 4096), NIGH[i] = Math.min(65535, div(16777216, DIST[i])); // from how far out an LED is, squared, 4096 to the edge, and one over that
for (let i = 0, a = 32768; i <= 1024; i++) {
  while (a > 0 && sin(a + 16384) < (i - 512) * 128) a -= 16;
  LIT[i] = (i * root(i * 1024)) >> 10, ALONG[i] = (a * 840) >> 16; // how bright a ring is this far round from its light, 1024 at it, and how far the colour has gone by there
}
for (let i = 0; i <= 256; i++) FADE[i] = ((256 - i) * root((256 - i) * 256)) >> 8; // across a stroke, from its edge inwards
for (let i = 0; i < 80; i++) HEART[i] = i >= 45 ? 256 : div(i * i * (135 - 2 * i) * 256, 91125); // and out softly before the middle of the ring, so a broad one has no corner there

function newState() {
  return { ph: new Uint32Array(3 * N), all: new Uint32Array(ALL.length), k: new Int32Array(4), want: new Int32Array(4), acc: 0, left: 0, run: 0, turn: 0, fresh: 1, tint: -1e9, C: new Uint32Array(4 * 256), R: new Uint8Array(W * 3), A: Array.from({ length: N }, () => ({ on: 0, S: new Int32Array(257), T: new Int32Array(257) })) };
}
function dye(s) { // only while the last knob turns
  s.tint = s.k[3];
  const at = clip((s.k[3] + ONE) * 4, 0, 8 * ONE - 1), n = at >> 16, t = (at & 65535) >> 8;
  for (let side = 0; side < 4; side++) for (let i = 0, j = 0, a = TINTS[n][side], b = TINTS[n + 1][side]; i < 256; i++) {
    if (i > STOPS[j + 1]) j++;
    s.C[side * 256 + i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), div((i - STOPS[j]) * 256, STOPS[j + 1] - STOPS[j]));
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < 3 * N; i++) s.ph[i] += GO[i % 3] + div(i, 3) * 23000; // each stroke has a pace of its own
  for (let i = 0; i < ALL.length; i++) s.all[i] += ALL[i];
  // the light goes round only while they are small rings, and finds its way back when they open
  const at = clip((s.k[2] + ONE) * 2, 0, 4 * ONE - 1), stop = at >> 16, pace = mix(TURN[stop], TURN[stop + 1], at & 65535) >> 16;
  s.turn = (s.turn + pace) & 65535;
  if (pace < 8) s.turn = (s.turn - (((s.turn << 16) >> 16) >> 6)) & 65535;
  if (s.left > 0) s.run += ((s.left >> 5) - s.run) >> 4, s.left = Math.max(0, s.left - s.run);
  else s.run = 0;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1280 : 256) * 256;
  if (s.fresh) {
    for (let i = 0; i < 3 * N; i++) s.ph[i] = (OPEN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    for (let i = 0; i < ALL.length; i++) s.all[i] = (BEGIN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    s.k.set(s.want), s.fresh = 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.left = Math.min(131072, s.left + ONE);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { k, C, R, A, ph } = s;
  if (s.tint !== k[3]) dye(s);
  const a1 = clip((k[0] + ONE) * 2, 0, 4 * ONE - 1), s1 = a1 >> 16, p1 = a1 & 65535, s2 = Math.min(3, (k[1] >> 16) - 1), p2 = k[1] - (s2 + 1) * ONE, a3 = clip((k[2] + ONE) * 2, 0, 4 * ONE - 1), s3 = a3 >> 16, p3 = a3 & 65535;
  const many = k[1] >> 8, lone = s2 ? 0 : ONE - p2, room = mix(ROOM[s2], ROOM[s2 + 1], p2), around = mix(ROUND[s3], ROUND[s3 + 1], p3), size = (mix(CURL[s3], CURL[s3 + 1], p3) * (65536 - around * (256 - Math.min(256, room)))) >> 16, rx = RX * size, ry = RY * size, closed = mix(CLOSED[s3], CLOSED[s3 + 1], p3);
  const wide = (((mix(WIDE[s1], WIDE[s1 + 1], p1) * room) >> 8) * mix(SLIM[s3], SLIM[s3 + 1], p3)) >> 8, glow = mix(GLOW[s1], GLOW[s1 + 1], p1);
  const slow = (i) => sin(ph[i] >>> 16), all = (i) => sin(s.all[i] >>> 16);
  // they lean and drift all together, as one sheet, so they never cross. Small rings do it less, and stay on the panel.
  const calm = 256 - ((around * 176) >> 8), nod = (mul(all(2), NOD) * calm) >> 8, c = sin(LEAN + nod + 16384), z = sin(LEAN + nod), cn = sin(nod + 16384), zn = sin(nod);
  const ux = div(c * 4096, rx), uy = div(z * 4096, rx), vx = -div(z * 4096, ry), vy = div(c * 4096, ry); // what a step across and a step down is on a ring, 2^20 to its edge
  const goX = 32 * ONE + ((all(3) * calm) >> 8) * 8, goY = 64 * ONE + ((all(4) * calm) >> 8) * 14;
  const shift = mul(all(5), 80);
  for (let i = 0; i < N; i++) {
    const q = A[i], g = i * 3, show = clip(many - i * 256, 0, 256);
    q.on = show;
    if (!show) continue;
    const off = (AWAY[i] * (ONE + slow(g + 2)) * 3) >> 1, slide = slow(g + 1) * 5;
    const hx = mix((HOME[s3][i][0] - 32) * ONE, (HOME[s3 + 1][i][0] - 32) * ONE, p3) + Math.floor((off * 213 - slide * 141) / 256), hy = mix((HOME[s3][i][1] - 64) * ONE, (HOME[s3 + 1][i][1] - 64) * ONE, p3) + Math.floor((off * 141 + slide * 213) / 256);
    const lx = hx + (i ? 0 : lone * LONE[0]), ly = hy + (i ? 0 : lone * LONE[1]), x = goX + mul(lx, cn) - mul(ly, zn), y = goY + mul(lx, zn) + mul(ly, cn);
    q.u = -Math.floor(((x >> 8) * ux + (y >> 8) * uy) / 256), q.v = -Math.floor(((x >> 8) * vx + (y >> 8) * vy) / 256);
    const th = SIDE[i] + mul(sin((s.all[0] >>> 16) + i * 16384), SWING) + mul(sin((s.all[1] >>> 16) + i * 16384), SWAY) + s.turn + (s.left ? -s.left : 0);
    q.c = sin(th + 16384) >> 4, q.s = sin(th) >> 4, q.hue = HUE[i] + mul(slow(g), 90) + shift;
    const dark = 40 + (((256 - show) * 1300) >> 8), gain = div(1048576, Math.max(64, 1024 - dark)), power = (Math.min(256, show * 4) * glow) >> 8; // half a stroke is lit half as far along
    for (let j = 0; j <= 256; j++) { // how bright it is this far round from its light, and one over how broad it is there
      const l = LIT[j * 4], lit = l <= dark ? 0 : Math.min(1024, ((l - dark) * gain) >> 10), sharp = closed + ((lit * (1024 - closed)) >> 10);
      q.S[j] = (sharp * power) >> 8, q.T[j] = div(1048576, Math.max(17, (wide * (300 + ((((sharp * sharp) >> 10) * 724) >> 10))) >> 10));
    }
  }
  // how far it is to the edge from an LED, by which way it is from the middle
  const REACH = s.REACH ||= new Int32Array(129);
  for (let i = 0; i <= 128; i++) { // 64ths of an LED
    const a = div(16777216, rx >> 2), b = div(16777216, ry >> 2);
    REACH[i] = div(16777216, Math.max(1, root(Math.floor((a * a * i + b * b * (128 - i)) / 128))));
  }
  // only a band along the edge is ever lit, and these are its two sides, 2^22 to the edge
  const near1 = 4096 - div(wide * 4096, rx >> 2) - 8, near2 = Math.min(4380, 4104 + div(47 * 4096, rx >> 2)), least = near1 > 200 ? (near1 * near1) >> 2 : 10000, most = (near2 * near2) >> 2;
  const more = Math.floor((ux * ux + vx * vx) / 131072);
  for (let y = 0; y < H; y++) {
    R.fill(0);
    let any = 0;
    for (let n = 0; n < N; n++) {
      const q = A[n];
      if (!q.on) continue;
      const u = q.u + y * uy, v = q.v + y * vy;
      let e = Math.floor((u * u + v * v) / 262144), de = Math.floor((2 * (u * ux + v * vx) + ux * ux + vx * vx) / 262144); // how far out an LED is, squared, and it goes up by two sums from one to the next
      for (let x = 0; x < W; x++, e += de, de += more) {
        if (e >= most) {
          if (de > 0) break; // past it, and going away
          continue;
        }
        if (e < least) continue;
        const i = e >> 12, d = DIST[i], nigh = NIGH[i], a = (u + x * ux) >> 8, b = (v + x * vx) >> 8;
        const near = clip((((a * q.c + b * q.s) >> 12) * nigh) >> 12, -4096, 4096), at = (near + 4096) >> 3;
        const sharp = q.S[at >> 2];
        if (!sharp) continue;
        const l = (a * nigh) >> 12, px = ((4096 - d) * REACH[Math.min(128, (l * l) >> 17)]) >> 12;
        const over = (px * q.T[at >> 2]) >> 12;
        if (over >= 256 || px < -44) continue;
        let tone = sharp * (d < 2880 ? (FADE[over] * HEART[d >> 6]) >> 8 : FADE[Math.max(0, over)]);
        tone = px < 45 ? ((tone >> 8) * (((px * 183) >> 6) + 128)) >> 10 : tone >> 10;
        if (tone > 255) tone = 255;
        if (!tone) continue;
        const side = b * q.c - a * q.s, on = side < 0 ? -ALONG[at] : ALONG[at], hue = clip(q.hue + (around ? on + (((((side >> 12) * nigh) >> 17) - on) * around >> 8) : on), 0, 767), f = (hue >> 8) * 256 + tone, w = blend(C[f], C[f < 768 ? f + 256 : f], hue & 255);
        const o = x * 3;
        any = 1;
        if (w >> 16 > R[o]) R[o] = w >> 16;
        if (((w >> 8) & 255) > R[o + 1]) R[o + 1] = (w >> 8) & 255;
        if ((w & 255) > R[o + 2]) R[o + 2] = w & 255;
      }
    }
    if (any) for (let x = 0, o = 0; x < W; x++, o += 3) if (R[o] | R[o + 1] | R[o + 2]) display.setPixel(x, y, R[o], R[o + 1], R[o + 2]);
  }
}
