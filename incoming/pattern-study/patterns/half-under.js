// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    A few pearls drift on black water under one wandering lamp and make room for each other, and the one it hangs over swells up like a moon. The water rises and falls across them: what is out of it takes the lamp, what is under it is blue, and where the two meet it is violet.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Pearls=0..4, Swell=-1..1, Tide=-1..1
// Knob 1: Phase. How much of each pearl the lamp shows. At 0 the lamp hangs over them and they are round; towards 1 it sinks between them until each is a half moon turned to it; towards -1 they are hollowed out to rings.
// Knob 2: Pearls. How many. At 0 six large ones in a pool a little wider and longer than the panel, at 2 fourteen, at 4 thirty-four small ones. The new ones push their way in.
// Knob 3: Swell. How far a pearl swells up as the lamp comes over it. At -1 not at all, and they are all of a size; at 0 to twice as wide as those far off; at 1 to more than four times, one moon and its seeds.
// Knob 4: Tide. How high the water stands. At -1 it is over nearly all of them and carries the light to the far ones, blue moons in a blue night; at 1 it has run out and they lie dry, large and close together.
// Buttons: K1 tap lets a drop fall under the lamp: its ring runs out, floods the pearls as it goes by and shoves them away, and they drift back over the hole it left.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 34, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 2850, LEAST = 24000; // how many pearls there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, and the smallest there is
const GO = [4785000, 3304000, 2621000, 1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000]; // how far each slow angle turns in a tick, 2^32 to a turn: three swells, the lamp across and down, two of the currents, the lamp's second way across and down, and the other two currents
const OPEN = [0, 41, 81, 0, 16, 0, 0, 90, 200, 0, 64]; // where each one opens, 256 to a turn
const SWELL = [[330, 600, 49152], [-690, 400, 36044], [730, 890, 26214]]; // each swell: 65536ths of a turn for an LED across and down, and how high it is, 65536 to half a pearl
const LAMP = 30 * 256, REACH = 1024; // how high the lamp hangs over the water, 256ths of an LED, and how far its light goes, squared, in sixteens
const DRY = [0x000000, 0x281c38, 0xac7c68, 0xfcdab0, 0xfffbec], WET = [0x000000, 0x0c1640, 0x243c84, 0x587cc4, 0xb8d4fa]; // a pearl out of the water, and one under it, from unlit to lit
const STEPS = 128;
const TIP = 190; // how much the water leans with a swell, 100 as it would
const DROP = 78643, RUN = 37137, OVER = 300; // a tap: how deep its ring is, how far it runs in a tick, and when it is over

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mix = (a, b, t) => a + mul(b - a, t);
const m24 = (a, b) => Math.floor((a * b) / 16777216);
const root = (v) => Math.floor(Math.sqrt(v));
const div = (a, b) => Math.trunc(a / b);
// two colours, t in 256ths
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
// tables, all in whole numbers, so both sides build the same ones
const SIN = new Int32Array(1025), POOL = new Int32Array(REACH), DIM = new Int32Array(168), SPARK = new Int32Array(257), DUSK = new Int32Array(257);
const LIT = new Uint32Array(512), SUNK = new Uint32Array(512);
const Q = new Int32Array(STEPS), BALL = new Int32Array(STEPS), STEEP = new Int32Array(STEPS), HOOP = new Int32Array(STEPS), LEAN = new Int32Array(STEPS), MOST = new Int32Array(STEPS); // by how far out on the pearl, squared, 64 steps to its edge: that distance, how high a pearl is there and how steep, how high a ring is and how steep, and the most any of it can face to the side
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, g = 16777216; i < REACH; i++) POOL[i] = 10486 + mul(55050, g >> 8), g = m24(g, 16721296); // the light at each distance from the lamp
for (let i = 0, g = 16777216; i < 168; i++) DIM[i] = 80 + ((g * 11) >> 20), g = m24(g, 16240000); // and through each depth of water
for (let i = 0, a, b; i <= 256; i++) a = i * i, a = mul(a, a), b = mul(a, a), SPARK[i] = mul(a, b), DUSK[i] = 256 - mul((i * (256 - i)) >> 4, (256 - i) * 35); // the 12th power, and how much green is left where the water's edge lies, which makes it violet
for (let i = 0; i < 512; i++) {
  const n = Math.min(3, i >> 7), t = (i - n * 128) * 2;
  LIT[i] = blend(DRY[n], DRY[n + 1], t), SUNK[i] = blend(WET[n], WET[n + 1], t);
}
for (let i = 0; i < STEPS; i++) {
  const v = i * 4 + 2, q = Q[i] = root(v * 65536), up = root(Math.max(0, 256 - v) * 65536), far = Math.max(410, q);
  BALL[i] = v < 256 ? up : (4096 - q) * 8, STEEP[i] = v < 256 ? Math.min(div(4194304, up), div(33554432, far)) : div(33554432, far);
  MOST[i] = div(4194304, root((v + 2) * 65536));
  const w = div((q - 2540) * 4096, 1556), a = Math.abs(w), in_ = root(Math.max(0, 16777216 - w * w));
  HOOP[i] = a < 4096 ? (in_ * 3) >> 2 : (4096 - a) * 3;
  LEAN[i] = div((in_ > 1000 && a < 4096 ? clip(div(w * 8085, in_), -32768, 32768) : w < 0 ? -32768 : 32768) * 1024, far);
}
const SIZE = new Int32Array(N), NEAR = new Int32Array(256); // how large each pearl is beside the others, and how much one swells by how far it is from the lamp, squared
for (let i = 0; i < N; i++) { const h = (i * 40503 + 9000) & 65535; SIZE[i] = 36000 + mul(mul(mul(h, h), h), 60000); }
for (let i = 0, g = 16777216; i < 256; i++) NEAR[i] = mul(g >> 8, 131072), g = m24(g, 16398000);
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint32Array(W * H), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, px: new Int32Array(N), py: new Int32Array(N), rad: new Int32Array(N), now: new Int32Array(N), // each pearl: where it is in its pool, how far it reaches, and how large it would be
    tx: 0, ty: 0, fresh: 1, phase: -1e9,
    HT: new Int32Array(STEPS), OUT: new Int32Array(STEPS), SLOPE: new Int32Array(STEPS), SIDE: new Int32Array(STEPS), UP: new Int32Array(STEPS), // what the first knob makes of a pearl: how high it is, how far in from its edge, how steep, and which way it faces
    SH: new Int32Array(257), SP: new Int32Array(257), WH: new Int32Array(257), WP: new Int32Array(257), // and what the lamp gives it, dry and wet
    S: new Int32Array(STEPS), E: new Int32Array(STEPS), V: new Int32Array(STEPS), F: new Int32Array(STEPS), RIM: new Int32Array(STEPS), TOP: new Int32Array(STEPS), DEEP: new Int32Array(STEPS), // one pearl from its middle out: which way it faces, how much of the lamp it gets without that, with and without the eye, how much of an LED is pearl, how much of that is out of the water, and how much light the water leaves
  };
}
// Where the lamp is, 65536ths of an LED.
const lampX = (s) => 30 * ONE + sin(s.ph[3] >>> 16) * 12 + sin(s.ph[7] >>> 16) * 5;
const lampY = (s) => 61 * ONE + sin(s.ph[4] >>> 16) * 20 + sin(s.ph[8] >>> 16) * 8;
function shape(s) { // only while the first knob turns
  const ring = Math.max(0, mul(-s.k[0], 52429)), low = mul(Math.max(0, s.k[0]), 50000), high = ONE - low, hush = ONE - (ring >> 2);
  s.phase = s.k[0];
  for (let i = 0; i < STEPS; i++) {
    const h = mix(BALL[i], HOOP[i], ring), a = mix(STEEP[i], LEAN[i], ring), sl = (a * Q[i]) >> 10, n = div(16777216, root(16777216 + sl * sl)), flat = div(1048576, Math.max(1229, Math.abs(sl)));
    s.HT[i] = h >> 4, s.OUT[i] = (h * flat) >> 12, s.SLOPE[i] = Math.abs(sl), s.SIDE[i] = clip((a * n) >> 12, -MOST[i], MOST[i]), s.UP[i] = n;
  }
  for (let i = 0; i <= 256; i++) {
    s.SH[i] = mul(mix(9830, 7864, low) + ((i * mix(10486, 24000, low)) >> 8) + ((((i * i) >> 4) * mix(26000, 38000, low)) >> 12), hush) >> 7, s.SP[i] = mul(mul(high, 14000), SPARK[i]) >> 7;
    s.WH[i] = mul(mul(low, 1572864) + ((i * (256 + i)) >> 8) * mix(21299, 28000, low), hush) >> 15, s.WP[i] = mul(mul(high, 13107), SPARK[i]) >> 7;
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  if (s.tap && ++s.tap > OVER) s.tap = 0;
  drift(s);
}
// The pearls go with the water and make room for each other, and between them they always cover as much of it.
function drift(s) {
  const { k, ph, px, py, rad, now } = s, one = k[2] < 0 ? mul(ONE + k[2], 29491) : mix(29491, ONE, k[2]), alike = Math.max(0, -k[2]), lx = lampX(s) + EDGE, ly = lampY(s) + 2 * EDGE, a = ph[9] >>> 16, b = ph[10] >>> 16, c = ph[6] >>> 16, d = ph[5] >>> 16;
  const many = 6 * ONE + k[1] + ((mul(k[1], k[1]) * 3) >> 1);
  let sum = 1;
  for (let i = 0; i < N; i++) {
    const x = (px[i] - lx) >> 16, y = (py[i] - ly) >> 16, at = (x * x + y * y) >> 4;
    const v = mul(mul(mix(SIZE[i], 56000, alike), clip(many - i * ONE, 0, ONE)), ONE + mul(one, (at < 256 ? NEAR[at] : 0) - 29491));
    now[i] = v, sum += mul(v, v);
    if (s.tap && s.tap < 150) { // a drop has fallen, and its ring shoves them out as it goes by
      const x = (px[i] - s.tx - EDGE) >> 8, y = (py[i] - s.ty - 2 * EDGE) >> 8, l = Math.max(1, root(x * x + y * y)), back = 6144 - ((s.tap * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += div(x * back, l) * 5, py[i] += div(y * back, l) * 5;
    }
  }
  const big = root(Math.floor(((FILL + mul(Math.max(0, k[3]), 1000)) * 4294967296) / sum));
  for (let i = 0; i < N; i++) {
    const r = Math.min(28 * ONE, (now[i] * big) >> 8);
    rad[i] = s.fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    px[i] += (sin(mul(py[i], 390) + a) + sin(mul(py[i], 780) - b)) >> 5;
    py[i] += (sin(mul(px[i], 780) + c) * 2 + sin(mul(px[i], 1560) - d)) >> 6;
  }
  for (let i = 1; i < N; i++) for (let j = 0; rad[i] > LEAST && j < i; j++) {
    if (rad[j] <= LEAST) continue;
    let x = px[i] - px[j], y = py[i] - py[j];
    if (x > DW >> 1) x -= DW; else if (x < -(DW >> 1)) x += DW;
    if (y > DH >> 1) y -= DH; else if (y < -(DH >> 1)) y += DH;
    x >>= 8, y >>= 8;
    const r = (rad[i] + rad[j]) >> 8, d2 = x * x + y * y;
    if (d2 >= r * r) continue;
    const l = Math.max(1, root(d2)), mx = div(x * (r - l), l) * 40, my = div(y * (r - l), l) * 40;
    px[i] += mx, py[i] += my, px[j] -= mx, py[j] -= my;
  }
  for (let i = 0; i < N; i++) {
    px[i] += px[i] < 0 ? DW : px[i] >= DW ? -DW : 0, py[i] += py[i] < 0 ? DH : py[i] >= DH ? -DH : 0;
  }
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    for (let i = 0; i < GO.length; i++) s.ph[i] = (OPEN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    s.k.set(s.want);
    for (let i = 0; i < N; i++) s.px[i] = (Math.floor(Math.random() * 4294967296) >>> 16) * 84, s.py[i] = (((i * 40503 + 20000) & 65535) * 168);
    for (let i = 0; i < 90; i++) drift(s), s.fresh = 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.tx = lampX(s), s.ty = lampY(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, ph, k, HT, OUT, SLOPE, SIDE, UP, SH, SP, WH, WP, S, E, V, F, RIM, TOP, DEEP } = s, at = ph.map((v) => v >>> 16);
  if (s.phase !== k[0]) shape(s);
  P.fill(0);
  const low = mul(Math.max(0, k[0]), 50000), lx = lampX(s), ly = lampY(s);
  const high = 29491 + (k[3] < 0 ? mul(-k[3], 55000) : -mul(k[3], 42000)), swell = 52429 - mul(22938, Math.abs(k[3])), flood = mul(Math.max(0, -k[3]), 42000), ring = s.tap * RUN, deep = s.tap ? div(DROP * (OVER - s.tap), OVER) : 0;

  // One pearl: its middle and how far it reaches, 65536ths of an LED.
  const pearl = (X, Y, r) => {
    const rr = r >> 8, ext = r + 40000;
    const y0 = Math.max(0, (Y - ext + 65535) >> 16), y1 = Math.min(H - 1, (Y + ext) >> 16), x0 = Math.max(0, (X - ext + 65535) >> 16), x1 = Math.min(W - 1, (X + ext) >> 16);
    if (x0 > x1 || y0 > y1 || rr < 160) return;
    const fx = (X - lx) >> 8, fy = (Y - ly) >> 8, f2 = ((fx * fx) >> 8) + ((fy * fy) >> 8), pool = f2 >> 12;
    if (pool >= REACH) return;
    // how deep it lies, 256 to half a pearl
    let z = high, wx = 0, wy = 0;
    for (let i = 0; i < 3; i++) {
      const [u, v, tall] = SWELL[i], a = mul(X, u) + mul(Y, v) + (i === 1 ? at[i] : -at[i]), c = mul(mul(sin(a + 16384), tall), swell) >> 4;
      z += mul(mul(sin(a), tall), swell), wx += c * u, wy += c * v;
    }
    wx = (wx >> 8) * TIP >> 8, wy = (wy >> 8) * TIP >> 8; // and how the water slopes there, for an LED
    if (deep) {
      const tx = (X - s.tx) >> 8, ty = (Y - s.ty) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 64 * ONE) z += mul(deep, sin(back >> 6));
    }
    z = clip(z >> 8, -300, 665);
    const glow = Math.min(ONE, POOL[pool] + flood); // deep water carries the light further
    // which way the lamp is, 4096ths
    const l0 = div(LAMP * 4096, root((f2 + 230400) * 256)), Lz = mix(l0, ((l0 * 205) >> 10) - 492, low), side = root(16777216 - Lz * Lz), off = Math.max(768, root(f2 * 256));
    const gx = div(div(-fx * side, off) * 65536, rr), gy = div(div(-fy * side, off) * 65536, rr), hn = div(16777216, root((8192 + 2 * Lz) * 4096));
    const iv = Math.floor(1099511627776 / (rr * rr)), lean = ((Math.abs(wx) + Math.abs(wy)) * rr) >> 12; // how steep the water is, 4096ths, as the pearl has it
    // from its middle out, in fine steps for a large one and coarse ones for a small one
    const fine = rr > 3300, sh = fine ? 14 : 15;
    const most = ((Math.abs(wx) + Math.abs(wy)) * ((rr >> 8) + 2)) >> 8; // the most the slope adds before the edge
    const soft = Math.min(256, Math.max(150 - mul(low, 95), div(163840, rr))); // a pearl fades over its last LED or two, and a half moon, which is lit up to its edge, over four
    let end = 0, lo = 1 << 30, hi = -lo;
    for (let i = fine ? 0 : 1; i < STEPS; i += fine ? 1 : 2, end++) {
      const edge = OUT[i] * rr, rim = (((edge >> 8) + 128) * soft) >> 8;
      if (rim <= 0 && i > 63) break;
      const up = UP[i], e = (up * Lz) >> 12;
      const f = div(rr * 4096, Math.max(1229, SLOPE[i] + lean)), t = (HT[i] - z) * f;
      lo = Math.min(lo, t - most * f), hi = Math.max(hi, t + most * f);
      S[end] = SIDE[i], F[end] = f, E[end] = e, V[end] = e + up, RIM[end] = clip(rim, 0, 256);
      TOP[end] = t, DEEP[end] = DIM[clip((z - HT[i]) >> 2, 0, 167)];
    }
    const all = lo >> 11 >= 128 ? 256 : hi >> 11 <= -128 ? 0 : -1; // all of it dry, all of it wet, or the water's edge goes across it
    const dx = x0 * 256 - (X >> 8), more = iv >> 3;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 256 - (Y >> 8);
      let kk = Math.floor(((dx * dx + dy * dy) * iv) / 1048576), dk = Math.floor(((512 * dx + 65536) * iv) / 1048576), g = ((dx * gx) >> 8) + ((dy * gy) >> 8), w = ((dx * wx) >> 8) + ((dy * wy) >> 8);
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, kk += dk, dk += more, g += gx, w += wx) {
        const i = Math.max(0, kk) >> sh;
        if (i >= end || !RIM[i]) continue;
        const to = (S[i] * (g >> 8)) >> 10, a = clip((to + E[i]) >> 4, 0, 256), b = clip(((to + V[i]) * hn) >> 16, 0, 256), dry = all < 0 ? clip(((TOP[i] - (w >> 8) * F[i]) >> 11) + 128, 0, 256) : all, rim = RIM[i];
        let c = 0;
        if (dry < 256) c = SUNK[Math.min(511, (((WH[a] + WP[b]) * glow) >> 16) * DEEP[i] >> 8)];
        if (dry > 0) c = blend(c, LIT[Math.min(511, ((SH[a] + SP[b]) * glow) >> 16)], dry);
        if (dry > 0 && dry < 256) c = (c & 0xff00ff) | ((((c & 0xff00) * DUSK[dry]) >> 8) & 0xff00);
        if (rim < 256) c = blend(0, c, rim);
        const u = P[o];
        P[o] = u ? Math.max(u & 0xff0000, c & 0xff0000) | Math.max(u & 0xff00, c & 0xff00) | Math.max(u & 255, c & 255) : c;
      }
    }
  };

  for (let i = 0; i < N; i++) {
    const r = s.rad[i], x = s.px[i] - EDGE, y = s.py[i] - 2 * EDGE;
    if (r > LEAST) for (const X of [x - DW, x, x + DW]) for (const Y of [y - DH, y, y + DH]) pearl(X, Y, r);
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) if (P[o]) display.setPixel(x, y, P[o] >>> 16, (P[o] >> 8) & 255, P[o] & 255);
}
