// ===== Patternflow pattern =====
// Title:   Borrowed Light
// Family:  light
// Fabric:  fields
// Idea:    Two panes hang in the dark with an apricot light and a violet one shut up in them. The two lean opposite ways and seep through the bar past each other, so that the panes slowly trade colours.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 717; two lights as two gases in a closed window: neither is made or lost, one is heavy when the other is buoyant, and a bar across the window lets a little of them through
// Round:   717
// ===============================
// @matrix 64x128
// @knobs Bar=-1..1, Panes=1..4, Part=-1..1, Glass=-1..1
// Knob 1: Bar. How the bar lies. At 0 it is level and the panes hang one over the other; at -1 it stands up and they are side by side; at 1 it cuts the window on a slant.
// Knob 2: Panes. How many the window is cut into, from one to four. A new one slides in from the end.
// Knob 3: Part. Whether the two lights keep apart. At -1 they go about together, one rose light that leaves a pane dim behind it; at 1 each has a pane to itself until they change over.
// Knob 4: Glass. What the light is seen through. At -1 it is clear and cut sharp, in the middle it is old and wavy, at 1 it is ribbed.
// Buttons: K1 tap opens the bar for a moment, and the two lights rush past each other to the other side.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const CW = 22, CH = 52, X0 = 10, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144; // the window in cells of two LEDs, where it hangs, a row of the grid, how much of each light a cell holds when it is spread evenly
const WARM = [0x000000, 0x1e1510, 0x4c3322, 0x9c6a42, 0xdc9e68, 0xf0bc8c, 0xf8dab8]; // what a level of the one light looks like
const COOL = [0x000000, 0x06181a, 0x123c40, 0x24686a, 0x4c9a94, 0x88c0b8, 0xc0dcd2]; // and of the other
const BOTH = [0x000000, 0x1c1024, 0x3e2844, 0x7a506e, 0xb08498, 0xd0aeb6, 0xe8d0d0]; // and where there is as much of the one as of the other
const VEIL = 17; // how uneven the light is, 256ths for each of six waves
const GO = [2210000, 1370000, 1890000, 1130000, 990000, 830000]; // the slow angles

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const ramp = (S) => Uint32Array.from({ length: 1024 }, (_, i) => {
  const n = (i * 6) >> 10, f = i * 6 - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 10)); }
  return c;
});
const HOT = ramp(WARM), COLD = ramp(COOL), ROSE = ramp(BOTH);
const TONE = Int32Array.from({ length: 1024 }, (_, i) => Math.min(1023, Math.floor((i * 1560) / (i + 410)))); // how bright a cell with so much light looks: twice the light is less than twice as bright
const PART = Int32Array.from({ length: 1024 }, (_, i) => Math.min(65535, Math.floor(1048576 / (i * 16 + 8)))); // one over a light
const FALL = Int32Array.from({ length: 1024 }, (_, i) => { // how the light falls off across an edge, by 256ths of the way out raised to the power of the shape
  const t = clip(Math.floor(((330 - i) * 1024) / 250), 0, 1024), u = clip(1024 - i, 0, 1024);
  return ((((t * t) >> 10) * (3072 - 2 * t)) >> 10) * 7 / 8 + ((((u * u) >> 10) * u) >> 10) / 8 | 0;
});
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const gas = () => ({ h: ints(CELLS), fx: ints(CELLS), fy: ints(CELLS) });
const newState = () => ({
  acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), warm: gas(), cool: gas(), tx: ints(CELLS), ty: ints(CELLS), px: ints(CELLS), py: ints(CELLS),
  bar: ints(5), dim: ints(5), nx: 0, ny: 16384, reach: 0, open: 0, kick: 0, ax: 0, ay: 0, lit: ints(CELLS), hue: ints(CELLS), glass: 9999, POW: ints(321), LX: ints(W), LF: ints(W), RIB: ints(W), SX: ints(528), SY: ints(528), SB: ints(1024), DB: ints(1024), rough: ints(W), row: ints(CW + 1), tint: ints(CW + 1),
});
function place(s) { // where the bars lie, and how much each lets through
  const { k, ph, bar, dim, px, py } = s;
  const a = k[0] < 0 ? (k[0] * 16384) >> 8 : (k[0] * 9400) >> 8; // a full turn is 65536
  s.nx = -sin(a), s.ny = sin(a + 16384);
  const wide = Math.abs(s.nx) * 22 + Math.abs(s.ny) * 52, slant = (Math.abs(s.nx) >> 4) * (Math.abs(s.ny) >> 4) >> 10; // half the window along the way across the bars, Q14 LEDs
  const half = ((wide >> 6) * (1024 - ((slant * 3) >> 2))) >> 10; // 256ths of an LED, short of the corners
  s.reach = wide >> 6;
  let sum = 0, at = 0;
  const own = [385, 220, 150, 280].map((v, i) => { const w = (v * clip(k[1] - i * 256, 0, 256)) >> 8; const q = w + ((w * sin((ph[4] >>> 16) + i * 23000)) >> 17); sum += q; return q; });
  for (let j = 0; j < 3; j++) at += own[j], bar[j] = Math.trunc((2 * half * at) / sum) - half, dim[j] = clip(k[1] - (j + 1) * 256, 0, 256);
  for (let y = 0, i = 0; y <= CH; y++) for (let x = 0; x <= CW; x++, i++) {
    const s0 = ((x * 2 - 22) * s.nx + (y * 2 - 52) * s.ny) >> 6, sx = s0 + (s.ny >> 6), sy = s0 + (s.nx >> 6); // the middle of the side this cell shares with the one before it
    let bx = 256, by = 256;
    for (let j = 0; j < 3; j++) if (dim[j]) {
      const w = clip(320 - (Math.abs(sx - bar[j]) >> 2), 0, 256), v = clip(320 - (Math.abs(sy - bar[j]) >> 2), 0, 256), shut = (dim[j] * (256 - s.open)) >> 8;
      bx = Math.min(bx, 256 - ((w * shut) >> 8)), by = Math.min(by, 256 - ((v * shut) >> 8));
    }
    px[i] = x > 0 && x < CW && y < CH ? 40 + ((bx * 210) >> 8) : 0, py[i] = y > 0 && y < CH && x < CW ? 40 + ((by * 210) >> 8) : 0;
  }
}
function flow(s, { h, fx, fy }, across, along, way) { // one light moves a tick: what is on its way already, the push of the fuller cell, and the pull
  const { px, py, tx, ty } = s, gx = (across * s.nx - along * s.ny) >> 14, gy = (across * s.ny + along * s.nx) >> 14;
  for (let i = 0; i < CELLS; i++) {
    if (px[i]) { const a = h[i - 1], b = h[i]; fx[i] = ((fx[i] + (((a - b) * 122) >> 10) + ((((a + b) >> 5) * gx) >> 10)) * px[i]) >> 8, tx[i] = fx[i] + (((a - b) >> 5) * px[i] >> 8); }
    if (py[i]) { const a = h[i - ST], b = h[i]; fy[i] = ((fy[i] + (((a - b) * 122) >> 10) + ((((a + b) >> 5) * gy) >> 10)) * py[i]) >> 8, ty[i] = fy[i] + (((a - b) >> 5) * py[i] >> 8); }
  }
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) h[i] += tx[i] - tx[i + 1] + ty[i] - ty[i + ST];
  s.ax = (s.ax + gx * way) & 65535, s.ay = (s.ay + gy * way) & 65535; // how far they have been carried
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  s.open -= (s.open >> 5) + (s.open > 0 ? 1 : 0), s.kick -= s.kick >> 5;
  const p = ph[0] >>> 16, q = ph[1] >>> 16, thick = 3 + (Math.abs(s.nx) >> 12), kick = s.kick >> 4, apart = Math.max(0, k[2]), along = Math.max(0, -k[2]);
  const wave = (p, q) => { const v = ((sin(p) * 3 + sin(q) * 2) * 3) >> 9; return mix(v, clip(v * 6, -420, 420), apart); }; // how a light is pulled, Q14
  const u = wave(p, q), a = mix(u, (u * 5) >> 3, along), b = mix(-wave(p - 6000, q + 5000), a, along);
  flow(s, s.warm, a + kick, ((sin(ph[2] >>> 16) >> 4) * thick) >> 6, 1);
  flow(s, s.cool, b - kick, ((sin(ph[3] >>> 16) >> 4) * thick) >> 6, -1);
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
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) s.warm.h[y * ST + x] = s.cool.h[y * ST + x] = ONE;
    place(s);
    for (let i = 0; i < 300; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    let less = 0;
    for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) less += (x * 2 - 21) * s.nx + (y * 2 - 51) * s.ny > 0 ? s.warm.h[i] >> 10 : -(s.warm.h[i] >> 10);
    s.open = 256, s.kick = less > 0 ? -4000 : 4000;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.acc >= TICK) place(s);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, POW, SX, SY, SB, DB, bar, dim, ph, rough, row, tint, lit, hue, ax, ay, LX, LF, RIB } = s, warm = s.warm.h, cool = s.cool.h;
  if (s.glass !== k[3]) {
    s.glass = k[3];
    const clear = Math.max(0, -k[3]), ribs = k[3] > 0 ? (k[3] * k[3]) >> 8 : 0;
    for (let i = 0; i <= 320; i++) { // how far out a spot is, 256ths of the way to the edge raised to a power: the higher, the squarer
      const r2 = (i * i) >> 6, r4 = Math.min(4096, (r2 * r2) >> 10), r8 = Math.min(4096, (r4 * r4) >> 10), r12 = Math.min(4096, (r8 * r4) >> 10), r24 = Math.min(4096, (r12 * r12) >> 10); // Q10
      POW[i] = Math.min(1023, mix(r12, r24, clear) >> 2);
    }
    for (let x = 0; x < W; x++) { // a rib is a lens: it shows what lies either side of it squeezed together, and is darker where it meets the next
      const e = clip((x - X0) * 8 + 4, 0, 351), mid = Math.floor(e / 58.75) * 235 >> 2, l = e - mid - 29;
      const at = clip(e + ((l * ribs * 13) >> 9) - 8, 0, 335);
      LX[x] = at >> 4, LF[x] = (at & 15) << 4, RIB[x] = (l * l * ribs * 84) >> 16;
    }
  }
  const sideX = Math.min(256, Math.abs(s.ny) >> 5), sideY = Math.min(256, Math.abs(s.nx) >> 5); // along a bar the window's own edge counts, across it the bar's
  for (let i = 0; i < 528; i++) SX[i] = (POW[Math.min(320, Math.floor(Math.abs(i - 264) * 32 / 22))] * sideX) >> 8; // eighths of an LED from the middle
  for (let i = 0; i < 1024; i++) { // across the bars, by eighths of an LED from the middle
    const d = (i - 512) * 32;
    let lo = -s.reach, hi = s.reach;
    for (let j = 0; j < 3; j++) if (dim[j]) { const b = bar[j]; if (b <= d) lo = Math.max(lo, mix(-s.reach, b + 500, dim[j])); else hi = Math.min(hi, mix(s.reach, b - 500, dim[j])); }
    const half = Math.max(256, (hi - lo) >> 1), off = Math.abs(d - ((lo + hi) >> 1)), r = off >= half + (half >> 2) ? 320 : (off * Math.floor(16777216 / half)) >> 16;
    SB[i] = POW[r], DB[i] = (r * r) >> 8;
  }
  const veil = VEIL - ((Math.max(0, -k[3]) * VEIL * 5) >> 12), wash = 330 + k[2] + Math.max(0, k[2]), full = 264 + ((Math.min(0, k[2]) * 80) >> 8), w0 = ph[5] >>> 16, w1 = ph[3] >>> 15, w2 = ph[4] >>> 14, w3 = ph[2] >>> 15;
  for (let x = 0; x < W; x++) rough[x] = (sin(x * 900 + w0) + sin(x * 1700 - w1)) >> 13;
  for (let y = 0, i = 0; y < CH; y++, i++) { // the light is a little uneven, like smoke, and the unevenness goes where the light goes
    const by = sin(y * 2300 - ay + w3), cy = y * 5900 - ay * 2, at = 512 * 4096 - 42 * s.nx + (y * 4 - 102) * s.ny;
    for (let x = 0; x < CW; x++, i++) {
      const bx = sin(x * 1900 + y * 700 - ax + w2), p = sin(x * 2100 + y * 2300 - ax - ay + by + w2), q = sin(cy - x * 1700 + bx * 2 - w3), r = sin(x * 5100 + y * 7300 - ax * 2 - ay * 2 + (by << 1) - w2);
      const a = Math.max(0, warm[i]) >> 8, b = Math.max(0, cool[i]) >> 8, d = DB[clip((at + x * 4 * s.nx) >> 12, 0, 1023)];
      lit[i] = (((a + b) * (256 + (((p * 2 + q * 3 + r) * veil) >> 14))) >> 9) * (full - ((d * 100) >> 8));
      hue[i] = clip(128 + (((((a * PART[Math.min(1023, (a + b) >> 4)]) >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * 10) >> 14), 0, 256);
    }
  }
  for (let y = 0; y < H; y++) {
    const cy = clip(y - Y0, 0, CH * 2 - 1), r0 = clip((cy - 1) >> 1, 0, CH - 1) * ST, r1 = clip((cy + 1) >> 1, 0, CH - 1) * ST, near = cy & 1; // two rows of cells, three parts to one
    for (let x = 0; x < CW; x++) { const a = near ? r0 : r1, b = near ? r1 : r0; row[x] = (lit[a + x] * 3 + lit[b + x]) >> 2, tint[x] = hue[a + x] * 3 + hue[b + x] - 512; }
    row[CW] = row[CW - 1], tint[CW] = tint[CW - 1];
    const ox = 12 + ((sin(y * 800 + w1) + sin(y * 1300 - w0)) >> 13), sy = (POW[Math.min(320, Math.floor(Math.abs(y * 2 - 127) * 128 / 52))] * sideY) >> 8, at = 512 * 4096 - 63 * s.nx + (y * 2 - 127) * s.ny;
    for (let x = 0; x < W; x++) {
      const out = Math.max(RIB[x], SX[x * 8 + ox] + sy + SB[clip(((at + x * 2 * s.nx) >> 12) + rough[x], 0, 1023)]);
      if (out > 1000) continue;
      const c0 = LX[x], q = row[c0] + (((row[c0 + 1] - row[c0]) * LF[x]) >> 8);
      const v = (TONE[clip(q >> 10, 0, 1023)] * FALL[out]) >> 10;
      if (v < 60) continue; // under what the panel shows
      const t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * LF[x]) >> 8), c = (t < 0 ? COLD : HOT)[v], d = ROSE[v], u = Math.abs(t) >> 1; // rose where they meet
      display.setPixel(x, y, mix(d >> 16, c >> 16, u), mix((d >> 8) & 255, (c >> 8) & 255, u), mix(d & 255, c & 255, u));
    }
  }
}
