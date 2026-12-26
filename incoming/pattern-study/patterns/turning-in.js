// ===== Patternflow pattern =====
// Title:   Turning In
// Family:  light
// Fabric:  plates
// Idea:    A tall lamp made of thin oval plates, one above the other with air between them. Each plate is turned a little further than the one under it and the whole of it keeps turning, so the outline goes from urn to column to bell. A cream light stands on one side and a wine-red one on the other, and over a minute or two they take turns to lead.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 718; a stack of ellipses turned one after another, each worked out column by column from its half width, its lean and its depth, lit by the direction its rim faces, with the plate above hiding what is behind it
// Round:   718
// ===============================
// @matrix 64x128
// @knobs Blade=-1..1, Wring=1..4, Eye=-1..1, Lamps=-1..1
// Knob 1: Blade. The shape of a plate. At -1 the plates are round and strung on a winding line, at 0 they are ovals, at 1 long narrow blades.
// Knob 2: Wring. How far each plate is turned from the one under it, from all facing nearly one way to a tight screw.
// Knob 3: Eye. Where it is seen from: a little below at -1, a little above at 0, from higher up and nearer at 1.
// Knob 4: Lamps. Which of the two lamps comes round to the front, the wine-red one at -1 and the cream one at 1; the other stays at its side, turned down.
// Buttons: K1 tap gives the lowest plate half a turn, and the plates above follow it one after another.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const PLATES = 23, PITCH = 1540, THICK = 800, AIR = 330; // how many plates, from one to the next, through one and the least air between two, 256ths of an LED
const CREAM = [0x000000, 0x130e0e, 0x483836, 0xb09890, 0xf0e0d6]; // what a level of the one light looks like
const WINE = [0x000000, 0x160a0d, 0x401d26, 0x703b45, 0x98646c]; // and of the other
const GO = [1530000, 1130000, 470000, 1870000, 2350000, 690000]; // the slow angles, 4294967296ths of a turn in a tick

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos = (a) => sin(a + 16384);
const ramp = (S) => Uint32Array.from({ length: 1024 }, (_, i) => {
  const n = i >> 8, f = i & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const PALE = ramp(CREAM), DEEP = ramp(WINE);
const root = (v) => { let r = 0; for (let b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const DEEPS = Int32Array.from({ length: 1025 }, (_, i) => root((1048576 - i * i) * 16)); // how far to the front the rim is by how far out it is, Q12
const UNIT = Int32Array.from({ length: 1025 }, (_, i) => Math.floor(524288 / root(Math.max(20, i) * 16))); // one over a length by its square in 1024ths, Q12
const LIFT = Int32Array.from({ length: 1025 }, (_, i) => Math.min(1023, (i * root(i * 1024) + i * i) >> 11)); // how bright a rim looks by how squarely the light meets it
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), to: 0, more: ints(PLATES), pale: ints(H + 1), deep: ints(H + 1), pl: Array.from({ length: PLATES }, () => ints(10)) });

function step(s) {
  const { k, ph, more } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  for (let i = PLATES - 1; i > 0; i--) more[i] += (more[i - 1] - more[i]) >> 2; // a plate follows the one under it
  more[0] += (s.to - more[0]) >> 4;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 6; i++) s.ph[i] = hash(seed + i);
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    if (s.to >= 1 << 24) { s.to -= 1 << 24; for (let i = 0; i < PLATES; i++) s.more[i] -= 1 << 24; }
    s.to += 32768;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, ph, more, pale, deep, pl } = s, [p0, p1, p2, p3, p4, p5] = Array.from(ph, (v) => v >>> 16);
  const round = Math.max(0, -k[0]), thin = Math.max(0, k[0]), hard = k[1] - 512, lead = 84 + ((sin(p5) * 100) >> 14), side = k[3] + (((256 - Math.abs(k[3])) * lead) >> 8), tilt = 62 + ((k[2] * (k[2] > 0 ? 84 : 116)) >> 8); // the two halves of K1, how hard it is wrung, which lamp leads just now and how far the eye looks down, 256ths
  const flat = 158 + ((round * 98) >> 8) - ((thin * 66) >> 8), full = 5050 - ((round * 1700) >> 8) + ((thin * 500) >> 8), swell = 1500 - ((round * 500) >> 8), wind = 700 + ((round * 1900) >> 8); // how deep a plate is for its width, half its width in 256ths of an LED, how far that goes up and down the stack, and how far the stack winds
  const turn = hard < 0 ? 1232 + ((hard * 1000) >> 8) : 1232 + ((hard * 900) >> 8), loose = (sin(p2) * 850) >> 14; // how far a plate is turned from the one under it, and how far that comes and goes
  const sway = (sin(p5 + 9000) * 2600) >> 14, la = 2400 + sway + ((side * (side > 0 ? 8600 : 1200)) >> 8), lb = 30800 + sway + ((side * (side > 0 ? 1200 : 8600)) >> 8); // where the two lamps stand: one comes round to the front and the other stays at its side
  const near1 = 4000 - Math.max(0, -side) * 5, glow = 256 - ((Math.max(0, side) * 90) >> 8), near2 = 4096 - Math.max(0, side) * 2; // a lamp that stays at its side is turned down, and so is the light that comes back from the room
  const lx = (cos(la) * near1) >> 14, lz = (sin(la) * near1) >> 14, rx = (cos(lb) * near2) >> 14, rz = (sin(lb) * near2) >> 14;
  const drop = (tilt * 2900) >> 8, pitch = PITCH + ((Math.max(0, k[2]) * 420) >> 8);
  for (let i = 0; i < PLATES; i++) { // from the foot up
    const u = i - 11, v = u * 2200, o = pl[i];
    const A = full + (((sin(v + p0) * 3 + sin(((v * 3) >> 1) - p1) * 2) * (swell >> 2)) >> 14), B = (A * flat) >> 8; // half the width of an oval and half its depth
    const th = p4 + u * (turn + loose) + ((sin(v - p3) * 5200) >> 14) + more[i], c = cos(th), n = sin(th), lean = v - p3 + more[i]; // which way it is turned, and where it hangs on the winding line
    const ac = (A * c) >> 14, as = (A * n) >> 14, bc = (B * c) >> 14, bs = (B * n) >> 14, w = root(ac * ac + bs * bs); // half its width as it is seen
    const kz = Math.trunc((ac * as - bs * bc) / w), h = Math.floor((A * B) / w), one = Math.floor(16777216 / A); // how its front leans to one side and how far it comes forward
    o[0] = 8192 + ((cos(lean) * wind) >> 14); // where its middle is, across
    o[1] = 16384 - u * pitch - drop - (THICK >> 1) + ((sin(u * 2900 + p1) * 900) >> 14) + ((((sin(lean) * wind) >> 14) * tilt) >> 8); // and down, a little closer here and wider there
    o[2] = w, o[3] = Math.floor(4194304 / w), o[4] = kz, o[5] = h;
    o[6] = (kz * one) >> 12, o[7] = (h * one) >> 12, o[8] = (w * one) >> 12;
    o[9] = clip(300 - ((u * u * u * u * 5) >> 8), 40, 256); // the ends go into the dark
  }
  const up = tilt >= 0;
  for (let x = 0; x < W; x++) {
    let lo = H, hi = -1, hid = up ? -1e6 : 1e6;
    for (let j = 0; j < PLATES; j++) { // from above the upper plate hides the one under it, and from below the lower one
      const o = pl[up ? PLATES - 1 - j : j], dx = x * 256 + 128 - o[0], inner = o[2] + 128 - Math.abs(dx);
      if (inner <= 0) continue;
      const q = clip((dx * o[3]) >> 10, -4096, 4096), e = DEEPS[Math.abs(q) >> 2];
      const y0 = o[1] + ((((o[4] * q + o[5] * e) >> 12) * tilt) >> 8), y1 = y0 + THICK, r = 256 - ((Math.min(768, inner) * 85) >> 8), taper = (r * r * (THICK >> 1)) >> 16; // a rim is thinner toward its ends
      const a = up ? Math.max(y0 + taper, hid) : y0 + taper, b = up ? y1 - taper : Math.min(y1 - taper, hid);
      hid = up ? Math.max(hid, y1 + AIR) : Math.min(hid, y0 - AIR);
      if (b <= a) continue;
      const nx = (o[7] * q - o[6] * e) >> 12, nz = (o[8] * e) >> 12, one = UNIT[Math.min(1024, (nx * nx + nz * nz) >> 14)];
      const m = (LIFT[clip((((nx * lx + nz * lz) >> 12) * one) >> 14, 0, 1024)] * o[9]) >> 8;
      const n = ((LIFT[clip((((nx * rx + nz * rz) >> 12) * one) >> 14, 0, 1024)] + ((((nz * one) >> 16) * glow) >> 8)) * o[9]) >> 8;
      for (let y = Math.max(0, a >> 8), z = Math.min(H - 1, (b - 1) >> 8); y <= z; y++) {
        const t = y * 256, cover = Math.min(b, t + 256) - Math.max(a, t), shade = (cover * (288 - (Math.max(0, t + 128 - y0) * 40 >> 8))) >> 8;
        if (y < lo || y > hi) { if (hi < 0) lo = y, hi = y - 1; while (lo > y) lo--, pale[lo] = deep[lo] = 0; while (hi < y) hi++, pale[hi] = deep[hi] = 0; }
        pale[y] += m * shade, deep[y] += n * shade;
      }
    }
    for (let y = lo; y <= hi; y++) {
      const m = pale[y] >> 8, n = deep[y] >> 8;
      if (m + n < 90) continue; // under what the panel shows
      const u = PALE[Math.min(1023, m)], v = DEEP[Math.min(1023, n)];
      display.setPixel(x, y, Math.min(255, (u >> 16) + (v >> 16)), Math.min(255, ((u >> 8) & 255) + ((v >> 8) & 255)), Math.min(255, (u & 255) + (v & 255)));
    }
  }
}
