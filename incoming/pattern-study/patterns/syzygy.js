// ===== Patternflow pattern =====
// Title:   Syzygy
// Family:  light
// Idea:    Three black discs float one before another off a dark wall, and each hides a lamp on its back. All there is to see is what leaks out round them: a ring of amber on the wall, blue and rose on the faces of the discs behind, and the shadows they throw through one another's light as they drift across and cover each other up.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 692; the light under each disc is the exact irradiance of a glowing disc on a surface facing it, from a table, with the discs between taken out of it as soft shadows
// Round:   692
// ===============================
// @matrix 64x128
// @knobs Apart=-1..1, Discs=0..4, Lift=-1..1, Tilt=-1..1
//
// Knob 1: Apart.
// Knob 2: Discs.
// Knob 3: Lift.
// Knob 4: Tilt.
// Buttons: K1 tap

const W = 64, H = 128, GW = 33, GH = 65, N = 5;
const TICK = 16667; // microseconds, 60 ticks a second
// each disc from the wall out: its radius and how far off the wall it floats, in 64ths of an LED
const RAD = [25, 18, 11.5, 8, 5.5].map((v) => v * 64), OFF = [10, 18, 24, 29, 33].map((v) => v * 64);
const PAL = [
  [0x000000, 0x200600, 0x782006, 0xd8500c, 0xffa040, 0xffe0a8],
  [0x000000, 0x00081c, 0x04285c, 0x0c60b8, 0x40a8f0, 0xc8ecff],
  [0x000000, 0x18000c, 0x5c0628, 0xc01c48, 0xf85c70, 0xffd0c8],
  [0x000000, 0x200600, 0x782006, 0xd8500c, 0xffa040, 0xffe0a8],
  [0x000000, 0x00081c, 0x04285c, 0x0c60b8, 0x40a8f0, 0xc8ecff],
];
const STOP = [20, 60, 130, 230, 350, 512]; // where each colour stands, 1024ths of the light at the lamp

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), s = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = s, SIN[i + 512] = -s;
}
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
// The light a glowing disc lays on a surface that faces it, Q12 of the light at the lamp itself: across by the square of how far out,
// 16ths of the square of its radius, down by how far off, 8ths of the radius
const QN = 193, HN = 33;
const LAY = new Int16Array(QN * HN);
for (let b = 0; b < HN; b++) for (let a = 0; a < QN; a++) {
  const q = a * 64, g = b * b * 16, n = q + g - 1024, d = root((q + g + 1024) * (q + g + 1024) - 4096 * q);
  LAY[b * QN + a] = d ? 2048 - ((n * 2048 / d) | 0) : 2048;
}
const RB = [], GR = [];
for (let k = 0; k < N; k++) {
  const rb = new Uint32Array(1025), gr = new Uint32Array(1025);
  for (let i = 0; i <= 1024; i++) {
    let j = 0; while (j < 4 && i > STOP[j + 1]) j++;
    const f = clip(Math.floor(((i - STOP[j]) * 256) / (STOP[j + 1] - STOP[j])), 0, 256), a = PAL[k][j], b = PAL[k][j + 1];
    const c = (s) => ((a >> s) & 255) * (256 - f) + ((b >> s) & 255) * f >> 6; // Q2
    rb[i] = c(16) * 65536 + c(0), gr[i] = c(8);
  }
  RB.push(rb), GR.push(gr);
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const PH = 6;

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) {
    params.st = { ph: new Uint32Array(N * PH), acc: 0, k: [0, 0, 0, 0], al: 0, av: 0, hold: 0, rb: [], gr: [] };
    for (let i = 0; i < N * PH; i++) params.st.ph[i] = rnd32();
    for (let i = 0; i < N; i++) params.st.rb.push(new Uint32Array(GW * GH)), params.st.gr.push(new Uint32Array(GW * GH));
  }
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.k[0] = clip(Math.floor(kv[0] * 256), -256, 256), s.k[1] = clip(Math.floor(kv[1] * 256), 0, 1024);
  s.k[2] = clip(Math.floor(kv[2] * 256), -256, 256), s.k[3] = clip(Math.floor(kv[3] * 256), -256, 256);
  if (input && input.btnPressed && input.btnPressed[0]) s.hold = 330;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    for (let i = 0; i < N; i++) for (let j = 0; j < PH; j++) s.ph[i * PH + j] += RATE[i * PH + j];
    if (s.hold) s.hold--;
    s.av += ((((s.hold ? 65536 : 0) - s.al) * 24) >> 14) - ((s.av * 1254) >> 14); // comes to rest without swinging past
    s.al += s.av;
  }
}
// x slow, x quick, y slow, y quick, which way it leans, how much
const RATE = [];
{ const sec = [[89, 53, 118, 67, 71, 83], [-77, 47, -101, 61, -59, 73], [67, -43, 91, -51, 53, 61], [-61, 37, 79, 45, -47, 53], [53, -31, -71, 41, 43, 47]];
  for (const a of sec) for (const v of a) RATE.push(Math.round(4294967296 / (v * 60))); }

function pose(s) {
  const D = [], k = s.k, ap = k[0] < 0 ? 24 + (((256 + k[0]) * 232) >> 8) : 256 + ((k[0] * 150) >> 8), al = (s.al * 7) >> 11;
  const lift = k[2] < 0 ? 256 + ((k[2] * 150) >> 8) : 256 + ((k[2] * 330) >> 8), tilt = k[3] < 0 ? 1900 + ((k[3] * 1900) >> 8) : 1900 + ((k[3] * 3200) >> 8);
  let px = 0, py = 0;
  for (let i = 0; i < N; i++) {
    const p = i * PH, a = (j) => s.ph[p + j] >>> 16;
    let x = ((sin16(a(0)) * (11 + i)) >> 8) + ((sin16(a(1)) * 5) >> 8), y = ((sin16(a(2)) * 26) >> 8) + ((sin16(a(3)) * 12) >> 8); // 64ths
    if (i) x += (px * 90) >> 8, y += (py * 90) >> 8;
    px = x, py = y;
    x = (x * ap) >> 8, y = (y * ap) >> 8;
    const grow = clip(k[1] - (i - 1) * 256, 0, 256);
    const lean = (tilt * (9000 + ((sin16(a(5)) * 7000) >> 14))) >> 14, w = a(4) + ((sin16(a(1)) * 9000) >> 14);
    D.push({ x, y, r: (RAD[i] * grow) >> 8, z: (OFF[i] * lift) >> 8, gx: (cos16(w) * lean) >> 14, gy: (sin16(w) * lean) >> 14 });
  }
  // when they line up, they do it round the one in the middle of the panel
  for (const d of D) { d.x = 2048 + ((d.x * (256 - al)) >> 8), d.y = 4096 + ((d.y * (256 - al)) >> 8), d.gx = (d.gx * (256 - al)) >> 8, d.gy = (d.gy * (256 - al)) >> 8; }
  while (D.length && D[D.length - 1].r < 96) D.pop();
  for (const d of D) {
    d.r2 = (d.r * d.r) >> 8; // LED squared, Q4
    d.iq = Math.floor(1048576 / d.r2), d.ih = Math.floor((8 * 65536) / d.r); // to the table's steps
    const g2 = d.gx * d.gx + d.gy * d.gy; // Q24
    d.most = Math.floor((d.r * root(g2)) / root(16777216 + g2)); // how far its rim rises and dips
  }
  return D;
}
// The light on one surface, the wall (at -1) or a disc's face, at every other LED: each lamp in front of it, less what the discs between keep off
function lay(s, D, on) {
  const rb = s.rb[on + 1], gr = s.gr[on + 1], n = D.length, f = on < 0 ? null : D[on];
  let x0 = 0, x1 = GW - 1, y0 = 0, y1 = GH - 1;
  if (f) x0 = clip((f.x - f.r) >> 7, 0, 32), x1 = clip(((f.x + f.r) >> 7) + 1, 0, 32), y0 = clip((f.y - f.r) >> 7, 0, 64), y1 = clip(((f.y + f.r) >> 7) + 1, 0, 64);
  for (let gy = y0; gy <= y1; gy++) rb.fill(0, gy * GW + x0, gy * GW + x1 + 1), gr.fill(0, gy * GW + x0, gy * GW + x1 + 1);
  for (let i = on + 1; i < n; i++) {
    const d = D[i], base = d.z - (f ? f.z : 0), B = [];
    for (let j = on + 1; j < i; j++) { const e = D[j], u = clip(Math.floor(((e.z - (f ? f.z : 0)) * 256) / base), 0, 256); B.push({ u: 256 - u, x: ((d.x * u) >> 8) - e.x, y: ((d.y * u) >> 8) - e.y, r2: (e.r * e.r) >> 6, k: Math.floor(4194304 / ((e.r * (((d.r * u) >> 8) + 64)) >> 6)) }); }
    const T = RB[i], U = GR[i];
    for (let gy = y0; gy <= y1; gy++) {
      const Y = gy * 128, dy = Y - d.y;
      for (let gx = x0; gx <= x1; gx++) {
        const X = gx * 128, dx = X - d.x, dz = (dx * d.gx + dy * d.gy) >> 12;
        const q = (((dx * dx + dy * dy + dz * dz) >> 8) * d.iq) >> 8; // 16ths of r2, Q8
        if (q >= 49152) continue;
        let h = base + clip(dz, -d.most, d.most);
        if (f) h -= clip(((X - f.x) * f.gx + (Y - f.y) * f.gy) >> 12, -f.most, f.most);
        h = (clip(h, 160, 16384) * d.ih) >> 8; if (h > 8191) h = 8191; // Q8
        const a = q >> 8, b = h >> 8, u = q & 255, w = h & 255, o = b * QN + a;
        let v = ((LAY[o] * (256 - u) + LAY[o + 1] * u) * 1 >> 8) * (256 - w) + ((LAY[o + QN] * (256 - u) + LAY[o + QN + 1] * u) >> 8) * w >> 8;
        for (const e of B) {
          const ex = ((X * e.u) >> 8) + e.x, ey = ((Y * e.u) >> 8) + e.y, m = e.r2 - ((ex * ex + ey * ey) >> 6);
          const c = clip(128 + ((m >> 4) * e.k >> 12), 0, 256);
          v = (v * (256 - c)) >> 8;
        }
        const t = Math.min(1024, v >> 2), k = gy * GW + gx;
        rb[k] += T[t], gr[k] += U[t];
      }
    }
  }
}
export function draw(display, params) {
  const s = params.st, D = pose(s), n = D.length;
  for (let on = -1; on < n - 1; on++) lay(s, D, on);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 64 + 32, Y = y * 64 + 32; let see = 256, r = 0, g = 0, b = 0;
    for (let i = n - 1; i >= -1 && see > 0; i--) {
      let c = 256;
      if (i >= 0) { const d = D[i], dx = X - d.x, dy = Y - d.y, dz = (dx * d.gx + dy * d.gy) >> 12, q = d.r * d.r - (dx * dx + dy * dy + dz * dz); c = clip(128 + Math.floor((q * 2) / d.r), 0, 256); }
      const w = (see * c) >> 8; see -= w;
      if (!w || i === n - 1) continue;
      const k = (y >> 1) * GW + (x >> 1), u = 2 * (x & 1) + 1, v = 2 * (y & 1) + 1, rb = s.rb[i + 1], gr = s.gr[i + 1], a = (4 - u) * (4 - v), e = u * (4 - v), f = (4 - u) * v, h = u * v;
      const m = rb[k] * a + rb[k + 1] * e + rb[k + GW] * f + rb[k + GW + 1] * h, G = gr[k] * a + gr[k + 1] * e + gr[k + GW] * f + gr[k + GW + 1] * h;
      r += Math.floor(m / 65536) * w, b += (m % 65536) * w, g += G * w;
    }
    r = Math.min(255, r >> 14), g = Math.min(255, g >> 14), b = Math.min(255, b >> 14);
    if (Math.max(r, g, b) > 9) display.setPixel(x, y, r, g, b);
  }
}
