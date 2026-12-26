// ===== Patternflow pattern =====
// Title:   Borrowed Light
// Family:  light
// Fabric:  fields
// Idea:    Two panes hang in the dark with one measure of light between them. It leans, gathers along the sill and seeps through the bar, so that one pane glows up from violet to ember while the other cools to dusk.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 717; light as a heavy gas in a closed window: it is never made or lost, it has weight and some swing, and a bar across the window lets a little of it through
// Round:   717
// ===============================
// @matrix 64x128
// @knobs Bar=-1..1, Panes=1..5, Lean=-1..1, Edge=-1..1
// Knob 1: Bar. How the bar lies. At 0 it is level and the panes hang one over the other; at -1 it stands up and they are side by side; at 1 it cuts the window on a slant.
// Knob 2: Panes. How many the window is cut into, from one to five. A new one slides in from the end.
// Knob 3: Lean. Where the light is drawn. At 0 it wanders; at -1 it is drawn to the first pane, at 1 to the last.
// Knob 4: Edge. At -1 the panes are cut clean, at 1 they melt into the dark.
// Buttons: K1 tap opens the bar for a moment, and the light rushes over to the side that has less.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const CW = 22, CH = 52, X0 = 10, Y0 = 12, ST = CW + 1, ONE = 262144; // the window in cells of two LEDs, where it hangs, a row of the grid, the light a cell holds when it is spread evenly
const GLOW = [0x000000, 0x140a22, 0x381848, 0x84204c, 0xd4402c, 0xf88c3c, 0xffd49c]; // what a level of light looks like, dusk to ember
const GO = [1870000, 1130000, 2310000, 710000, 1490000, 930000]; // the slow angles

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const COL = Uint32Array.from({ length: 1024 }, (_, i) => {
  const m = GLOW.length - 1, n = (i * m) >> 10, f = i * m - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (GLOW[n] >> b) & 255, q = (GLOW[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 10)); }
  return c;
});
const TONE = Int32Array.from({ length: 1024 }, (_, i) => Math.floor((i * 1023 * 1.0) / (i + 170))); // how bright a cell with so much light looks: twice the light is less than twice as bright
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const newState = () => ({
  acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), h: ints(ST * (CH + 1)), fx: ints(ST * (CH + 1)), fy: ints(ST * (CH + 1)), px: ints(ST * (CH + 1)), py: ints(ST * (CH + 1)),
  bar: ints(4), dim: ints(4), nx: 0, ny: 16384, open: 0, kick: 0, edge: 9999, FE: ints(640), BAR: ints(640), top: ints(W), low: ints(W), row: ints(CW + 2),
});
function place(s) { // where the bars lie, and how much each lets through
  const { k, ph, bar, dim, px, py } = s;
  const a = k[0] < 0 ? (k[0] * 16384) >> 8 : (k[0] * 9400) >> 8; // a full turn is 65536
  s.nx = -sin(a), s.ny = sin(a + 16384);
  const wide = Math.abs(s.nx) * 22 + Math.abs(s.ny) * 52, slant = (Math.abs(s.nx) >> 4) * (Math.abs(s.ny) >> 4) >> 10; // half the window along the way across the bars, Q14 LEDs
  const half = ((wide >> 6) * (1024 - ((slant * 3) >> 2) )) >> 10; // 256ths of an LED, short of the corners
  let sum = 0, at = 0;
  const own = [330, 230, 270, 240, 280].map((v, i) => { const w = (v * clip(k[1] - i * 256, 0, 256)) >> 8; const q = w + ((w * sin((ph[4] >>> 16) + i * 23000)) >> 16); sum += q; return q; });
  for (let j = 0; j < 4; j++) at += own[j], bar[j] = Math.trunc((2 * half * at) / sum) - half, dim[j] = clip(k[1] - (j + 1) * 256, 0, 256);
  for (let y = 0, i = 0; y <= CH; y++) for (let x = 0; x <= CW; x++, i++) {
    const s0 = ((x * 2 - 22) * s.nx + (y * 2 - 52) * s.ny) >> 6, sx = s0 + (s.ny >> 6), sy = s0 + (s.nx >> 6); // the middle of the side this cell shares with the one before it
    let bx = 256, by = 256;
    for (let j = 0; j < 4; j++) if (dim[j]) {
      const w = clip(320 - (Math.abs(sx - bar[j]) >> 2), 0, 256), v = clip(320 - (Math.abs(sy - bar[j]) >> 2), 0, 256), shut = (dim[j] * (256 - s.open)) >> 8;
      bx = Math.min(bx, 256 - ((w * shut) >> 8)), by = Math.min(by, 256 - ((v * shut) >> 8));
    }
    px[i] = x > 0 && x < CW && y < CH ? 40 + ((bx * 210) >> 8) : 0, py[i] = y > 0 && y < CH && x < CW ? 40 + ((by * 210) >> 8) : 0;
  }
}
function step(s) {
  const { k, h, fx, fy, px, py, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  s.open -= (s.open >> 5) + (s.open > 0 ? 1 : 0), s.kick -= s.kick >> 5;
  const roam = 256 - ((Math.abs(k[2]) * 170) >> 8);
  const across = ((k[2] * 105) >> 8) + ((((sin(ph[0] >>> 16) * 3 + sin(ph[1] >>> 16) * 2) >> 9) * roam) >> 8) + (s.kick >> 4), along = (sin(ph[2] >>> 16) + sin(ph[3] >>> 16)) >> 9; // how the light is pulled, Q14
  const gx = (across * s.nx - along * s.ny) >> 14, gy = (across * s.ny + along * s.nx) >> 14;
  for (let y = 0, i = 0; y <= CH; y++) for (let x = 0; x <= CW; x++, i++) {
    if (px[i]) { const a = h[i - 1], b = h[i]; fx[i] = ((fx[i] + (((a - b) * 61) >> 10) + ((((a + b) >> 5) * gx) >> 10)) * px[i]) >> 8; }
    if (py[i]) { const a = h[i - ST], b = h[i]; fy[i] = ((fy[i] + (((a - b) * 61) >> 10) + ((((a + b) >> 5) * gy) >> 10)) * py[i]) >> 8; }
  }
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) h[i] += fx[i] - fx[i + 1] + fy[i] - fy[i + ST];
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1280 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 6; i++) s.ph[i] = hash(seed + i);
    s.k.set(s.want);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) s.h[y * ST + x] = ONE;
    place(s);
    for (let i = 0; i < 600; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    let less = 0;
    for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) less += (x * 2 - 21) * s.nx + (y * 2 - 51) * s.ny > 0 ? s.h[i] >> 10 : -(s.h[i] >> 10);
    s.open = 256, s.kick = less > 0 ? -4000 : 4000;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.acc >= TICK) place(s);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, h, FE, BAR, bar, dim, ph, top, low, row } = s;
  if (s.edge !== k[3]) { // how the light falls off across an edge, by eighths of an LED from 10 LEDs outside it, of 1024
    s.edge = k[3];
    const w = k[3] < 0 ? mix(44, 9, -k[3]) : mix(44, 150, k[3]), wide = k[3] < 0 ? mix(110, 60, -k[3]) : mix(110, 150, k[3]);
    for (let i = 0; i < 640; i++) {
      const d = i - 80, t = clip(Math.trunc(((d + (w >> 1)) * 1024) / (w + (w >> 1))), 0, 1024), u = clip(Math.trunc(((d + 80) * 1024) / (80 + wide)), 0, 1024);
      const a = (((t * t) >> 10) * (3072 - 2 * t)) >> 10, b = (((u * u) >> 10) * u) >> 10;
      FE[i] = (a * 860 + b * 164) >> 10;
    }
  }
  for (let i = 0; i < 640; i++) { // the same across the bars, by eighths of an LED from the middle
    let m = 1024;
    for (let j = 0; j < 4; j++) if (dim[j]) { const d = Math.abs((i - 320) * 64 - bar[j] * 2) >> 6, f = FE[clip(d + 56, 0, 639)]; m = Math.min(m, 1024 - (((1024 - f) * dim[j]) >> 8)); }
    BAR[i] = m;
  }
  const w0 = ph[5] >>> 16, w1 = ph[3] >>> 15;
  for (let x = 0; x < W; x++) top[x] = (sin(x * 1900 + w0) + sin(x * 3300 - w1)) >> 12, low[x] = (sin(x * 2100 - w0) + sin(x * 2900 + w1)) >> 12;
  for (let y = 0; y < H; y++) {
    const cy = clip(y - Y0, 0, CH * 2 - 1), r0 = clip((cy - 1) >> 1, 0, CH - 1) * ST, r1 = clip((cy + 1) >> 1, 0, CH - 1) * ST, near = cy & 1; // two rows of cells, three parts to one
    for (let x = 0; x < CW; x++) { const a = h[r0 + x], b = h[r1 + x]; row[x] = near ? (a * 3 + b) >> 2 : (a + b * 3) >> 2; }
    const ol = (sin(y * 1700 + w1) + sin(y * 2700 - w0)) >> 12, or = (sin(y * 1500 - w1) + sin(y * 3100 + w0)) >> 12, up = y < 64, dy = 80 + (up ? y - Y0 : Y0 + CH * 2 - 1 - y) * 8 + 4;
    let across = ((((y * 2 - 127) * s.ny - 63 * s.nx) >> 12)) + 320 + 0;
    for (let x = 0; x < W; x++) {
      const cx = clip(x - X0, 0, CW * 2 - 1), q0 = row[clip((cx - 1) >> 1, 0, CW - 1)], q1 = row[clip((cx + 1) >> 1, 0, CW - 1)], q = cx & 1 ? (q0 * 3 + q1) >> 2 : (q0 + q1 * 3) >> 2;
      const ex = FE[clip(80 + (x < 32 ? x - X0 : X0 + CW * 2 - 1 - x) * 8 + 4 + (x < 32 ? ol : or), 0, 639)], ey = FE[clip(dy + (up ? top[x] : low[x]), 0, 639)];
      const sb = (((x * 2 - 63) * s.nx + (y * 2 - 127) * s.ny) >> 12) + 320;
      const v = (((TONE[clip(q >> 11, 0, 1023)] * ex) >> 10) * ((ey * BAR[clip(sb, 0, 639)]) >> 10)) >> 10;
      if (v < 60) continue; // under what the panel shows
      const c = COL[v];
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
