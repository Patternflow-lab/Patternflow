// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    A bed of pearls lies under black water, and one lamp wanders over it. Where the water is deep a pearl is a blue glow; where it falls the pearl breaks the surface and turns warm.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Pearls=0..4, Bed=-1..1, Tide=-1..1
// Knob 1: Phase. How much of each pearl the lamp shows. At 0 the lamp hangs over them and they are round; towards 1 it sinks between them until each is a crescent with its lit side to the lamp; towards -1 they are hollowed out to rings.
// Knob 2: Pearls. How many. At 0 two dozen large ones, at 2 some forty, at 4 nearly a hundred small ones.
// Knob 3: Bed. How they lie. At 0 side by side; towards -1 they part into strands that sway; towards 1 the bed runs away from you, large at your feet and small at the far shore.
// Knob 4: Tide. How high the water stands. At -1 it covers nearly all of them and the panel is blue; at 1 it has run out and the lamp finds them dry.
// Buttons: K1 tap lets a drop fall under the lamp: a ring of low water runs out from it, and the pearls come up as it passes.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const WIDE = 1277952, LESS = 153354; // from one pearl to the next with the second knob at 0, 65536ths of an LED, and how much of it goes with each step of the knob
const CT = 64230, ST = 13020, ROW = 56756; // the tilt of the bed, and how far apart its rows are for a pitch of 65536
const GO = [4785000, 3304000, 2621000, 1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000]; // how far each slow angle turns in a tick, 2^32 to a turn: three swells, the lamp across and down, the sway of the bed and of the strands, the lamp's second way across and down, and where the bed has slid to
const OPEN = [0, 41, 81, 0, 16, 0, 0, 90, 200, 0, 64]; // where each one opens, 256 to a turn
const SWELL = [[230, 428, 49152], [-490, 282, 36044], [522, 636, 26214]]; // each swell: 65536ths of a turn for an LED across and down, and how high it is, 65536 to half a pearl
const LAMP = 30 * 256, REACH = 1024; // how high the lamp hangs over the bed, 256ths of an LED, and how far its light goes, squared, in sixteens
const DRY = [0x000000, 0x2c1e1c, 0xa48c78, 0xfce4c4, 0xfffcf0], WET = [0x000000, 0x042c40, 0x106884, 0x4cacc0, 0xbcf4f8]; // a pearl out of the water, and one under it, from unlit to lit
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
const SIN = new Int32Array(1025), POOL = new Int32Array(REACH), DIM = new Int32Array(168), SPARK = new Int32Array(257);
const LIT = new Uint32Array(512), SUNK = new Uint32Array(512);
const Q = new Int32Array(512), BALL = new Int32Array(512), STEEP = new Int32Array(512), HOOP = new Int32Array(512), LEAN = new Int32Array(512); // by how far out on the pearl, squared, 256 to its edge: that distance, how high a pearl is there and how steep, and how high a ring is and how steep
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, g = 16777216; i < REACH; i++) POOL[i] = 8520 + mul(57016, g >> 8), g = m24(g, 16721296); // the light at each distance from the lamp
for (let i = 0, g = 16777216; i < 168; i++) DIM[i] = 80 + ((g * 11) >> 20), g = m24(g, 16240000); // and through each depth of water
for (let i = 0, a, b; i <= 256; i++) a = i * i, a = mul(a, a), b = mul(a, a), SPARK[i] = mul(a, b); // the 12th power
for (let i = 0; i < 512; i++) {
  const n = Math.min(3, i >> 7), t = (i - n * 128) * 2;
  LIT[i] = blend(DRY[n], DRY[n + 1], t), SUNK[i] = blend(WET[n], WET[n + 1], t);
  const q = Q[i] = root(i * 65536), up = root(Math.max(0, 256 - i) * 65536), far = Math.max(410, q);
  BALL[i] = i < 256 ? up : (4096 - q) * 8, STEEP[i] = i < 256 ? Math.min(div(4194304, up), div(33554432, far)) : div(33554432, far);
  const w = div((q - 2540) * 4096, 1556), a = Math.abs(w), in_ = root(Math.max(0, 16777216 - w * w));
  HOOP[i] = a < 4096 ? (in_ * 3) >> 2 : (4096 - a) * 3;
  LEAN[i] = div((in_ > 1000 && a < 4096 ? clip(div(w * 8085, in_), -32768, 32768) : w < 0 ? -32768 : 32768) * 1024, far);
}
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint32Array(W * H), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, tx: 0, ty: 0, fresh: 1, phase: -1e9,
    HT: new Int32Array(512), OUT: new Int32Array(512), FLAT: new Int32Array(512), SIDE: new Int32Array(512), UP: new Int32Array(512), // what the first knob makes of a pearl: how high it is, how far in from its edge, how flat, and which way it faces
    SH: new Int32Array(257), SP: new Int32Array(257), WH: new Int32Array(257), WP: new Int32Array(257), // and what the lamp gives it, dry and wet
  };
}
// Where the lamp is, 65536ths of an LED.
const lampX = (s) => 30 * ONE + sin(s.ph[3] >>> 16) * 12 + sin(s.ph[7] >>> 16) * 5;
const lampY = (s) => 61 * ONE + sin(s.ph[4] >>> 16) * 23 + sin(s.ph[8] >>> 16) * 9;
function shape(s) { // only while the first knob turns
  const ring = Math.max(0, mul(-s.k[0], 52429)), low = Math.max(0, s.k[0]), high = ONE - low, hush = ONE - (ring >> 2);
  s.phase = s.k[0];
  for (let i = 0; i < 512; i++) {
    const h = mix(BALL[i], HOOP[i], ring), a = mix(STEEP[i], LEAN[i], ring), sl = (a * Q[i]) >> 10, n = div(16777216, root(16777216 + sl * sl)), flat = div(1048576, Math.max(1229, Math.abs(sl)));
    s.HT[i] = h >> 4, s.OUT[i] = (h * flat) >> 12, s.FLAT[i] = flat, s.SIDE[i] = (a * n) >> 12, s.UP[i] = n;
  }
  for (let i = 0; i <= 256; i++) {
    s.SH[i] = mul(mul(high, 9830) + ((i * mix(10486, 62259, low)) >> 8) + ((i * i * mul(high, 23593)) >> 16), hush) >> 7, s.SP[i] = mul(mul(high, 19661), SPARK[i]) >> 7;
    s.WH[i] = mul(i * mix(42598, 62259, low), hush) >> 15, s.WP[i] = mul(mul(high, 13107), SPARK[i]) >> 7;
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  if (s.tap && ++s.tap > OVER) s.tap = 0;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    s.fresh = 0;
    for (let i = 0; i < GO.length; i++) s.ph[i] = (OPEN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.tx = lampX(s), s.ty = lampY(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, ph, k, HT, OUT, FLAT, SIDE, UP, SH, SP, WH, WP } = s, at = ph.map((v) => v >>> 16);
  if (s.phase !== k[0]) shape(s);
  P.fill(0);
  const low = Math.max(0, k[0]), part = Math.max(0, -k[2]), away = Math.max(0, k[2]) * 688, lx = lampX(s), ly = lampY(s); // away: how fast the bed shrinks as it goes, 2^32ths for an LED
  const p = WIDE - mul(LESS, k[1]), gap = mul(mul(p, ROW), ONE + mul(49152, part)), slip = mul(mul(p, 24248), part);
  const high = 29491 + (k[3] < 0 ? mul(-k[3], 49152) : -mul(k[3], 52429)), swell = 52429 - mul(22938, Math.abs(k[3])), ring = s.tap * RUN, deep = s.tap ? div(DROP * (OVER - s.tap), OVER) : 0;

  // One pearl: its middle and how far it reaches, 65536ths of an LED.
  const pearl = (X, Y, r) => {
    const rr = r >> 8, ext = r + 40000;
    const y0 = Math.max(0, (Y - ext + 65535) >> 16), y1 = Math.min(H - 1, (Y + ext) >> 16), x0 = Math.max(0, (X - ext + 65535) >> 16), x1 = Math.min(W - 1, (X + ext) >> 16);
    if (x0 > x1 || y0 > y1 || rr < 300) return;
    const fx = (X - lx) >> 8, fy = (Y - ly) >> 8, f2 = ((fx * fx) >> 8) + ((fy * fy) >> 8), pool = f2 >> 12;
    if (pool >= REACH) return;
    // how deep it lies, 256 to half a pearl
    let z = high;
    for (let i = 0; i < 3; i++) z += mul(mul(sin(mul(X, SWELL[i][0]) + mul(Y, SWELL[i][1]) + (i === 1 ? at[i] : -at[i])), SWELL[i][2]), swell);
    if (deep) {
      const tx = (X - s.tx) >> 8, ty = (Y - s.ty) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 64 * ONE) z += mul(deep, sin(back >> 6));
    }
    z = Math.max(26, z >> 8);
    if (z > 665) return;
    const glow = POOL[pool];
    // which way the lamp is, 4096ths
    const l0 = div(LAMP * 4096, root((f2 + 230400) * 256)), Lz = mix(l0, ((l0 * 205) >> 10) - 492, low), side = root(16777216 - Lz * Lz), off = Math.max(768, root(f2 * 256));
    const gx = div(div(-fx * side, off) * 65536, rr), gy = div(div(-fy * side, off) * 65536, rr), hn = div(16777216, root((8192 + 2 * Lz) * 4096));
    const iv = Math.floor(1099511627776 / (rr * rr)), zr = z * rr;
    const dx = x0 * 256 - (X >> 8), more = iv >> 3;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 256 - (Y >> 8);
      let kk = Math.floor(((dx * dx + dy * dy) * iv) / 1048576), dk = Math.floor(((512 * dx + 65536) * iv) / 1048576), g = ((dx * gx) >> 8) + ((dy * gy) >> 8);
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, kk += dk, dk += more, g += gx) {
        const i = Math.max(0, kk >> 12);
        if (i > 511) continue;
        const edge = OUT[i] * rr, rim = (edge >> 8) + 128;
        if (rim <= 0) continue;
        const face = ((SIDE[i] * (g >> 8)) >> 10) + ((UP[i] * Lz) >> 12), a = clip(face >> 4, 0, 256), b = clip(((face + UP[i]) * hn) >> 16, 0, 256), dry = ((edge - ((zr * FLAT[i]) >> 8)) >> 8) + 128;
        let c = 0;
        if (dry < 256) c = SUNK[Math.min(511, (((WH[a] + WP[b]) * glow) >> 16) * DIM[clip((z - HT[i]) >> 2, 0, 167)] >> 8)];
        if (dry > 0) c = dry < 256 ? blend(c, LIT[Math.min(511, ((SH[a] + SP[b]) * glow) >> 16)], dry) : LIT[Math.min(511, ((SH[a] + SP[b]) * glow) >> 16)];
        if (rim < 256) c = blend(0, c, rim);
        const u = P[o];
        P[o] = u ? Math.max(u & 0xff0000, c & 0xff0000) | Math.max(u & 0xff00, c & 0xff00) | Math.max(u & 255, c & 255) : c;
      }
    }
  };

  // the bed: rows of pearls, tilted, and when it runs away from you every step is smaller than the one before
  const wide = away ? 112 * ONE : 48 * ONE + part * 8, up = away ? -116 * ONE : -76 * ONE, down = 76 * ONE;
  const rows = div(mul(wide, CT) + mul(-up, ST) + 14 * ONE, gap) + 1, bx = sin(at[9]) * 14, by = sin(at[10]) * 14;
  for (let j = -rows; j <= rows; j++) {
    const a = j * gap + bx, b0 = (j & 1 ? p >> 1 : 0) + j * slip + by, as = mul(a, ST), ac = mul(a, CT);
    const i0 = Math.floor((mul(up - as, 66869) - b0) / p), i1 = Math.floor((mul(down - as, 66869) - b0) / p) + 1;
    for (let i = i0; i <= i1; i++) {
      const b = i * p + b0;
      let x = ac - mul(b, ST), y = as + mul(b, CT), r = p >> 1;
      if (away) { // e to the u, less one, over u
        const u = Math.floor((y * away) / 4294967296), e = ONE + (mul(u, ONE + div(mul(u, ONE + (mul(u, ONE + div(u, 5)) >> 2)), 3)) >> 1), big = ONE + mul(u, e);
        x = mul(x, big), y = mul(y, e), r = mul(r, big);
      }
      if (y < -80 * ONE || y > 80 * ONE || x < -wide || x > wide) continue;
      const Y = y + 64 * ONE;
      let X = x + 32 * ONE + ((sin(mul(Y, 313) + at[5]) * 5) >> 1);
      if (part) X += mul(sin(mul(Y, 355) + j * 8344 + at[6]), part) * 7;
      pearl(X, Y, r);
    }
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) if (P[o]) display.setPixel(x, y, P[o] >>> 16, (P[o] >> 8) & 255, P[o] & 255);
}
