// ===== Patternflow pattern =====
// Title:   Syzygy
// Family:  light
// Idea:    Three black discs hang one before another off a dark wall, and each hides a lamp on its back. All there is to see is what leaks out round them: pale rose light on the wall, amber and blue on the faces of the discs behind, and the shadows they cut out of one another's light as they swing round and cover each other up.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 692; the light under each disc is the irradiance a glowing disc lays on a surface facing it, worked out once into a table, and the discs between take their soft shadows out of it
// Round:   692
// ===============================
// @matrix 64x128
// @knobs Apart=-1..1, Discs=0..4, Lift=-1..1, Tilt=-1..1
//
// Knob 1: Apart. How far they swing from one another: gathered one inside another at -1, strung out down the panel at 1.
// Knob 2: Discs. How many there are: the large one alone at 0, three at 2, five at 4. One that comes in grows from nothing.
// Knob 3: Lift. How far they hang off what is behind them: pressed close, a thin bright rim, at -1; far out, a wide low glow, at 1.
// Knob 4: Tilt. How far they tip: square to the wall at -1 and round, leaning hard at 1, one side almost touching and the other wide open.
// Buttons: K1 tap calls them into line. They slide in one before another, hang there for a few seconds and swing apart again.

const W = 64, H = 128, GW = 33, GH = 65; // the light is worked out at every other LED, in the corner between four
const N = 5, PH = 6; // discs, and clocks to each
const TICK = 16667; // microseconds, 60 ticks a second
const CLOSE = 160, NEAR = 256; // 2.5 and 4 LEDs
// each disc from the wall out, in 64ths of an LED: its radius, how far off the wall it hangs, and how far it swings across and up.
// The first three swing round the middle, the fourth round the second and the fifth round the third.
const RAD = [1600, 1152, 736, 512, 352], OFF = [640, 1216, 1664, 1984, 2240], SX = [-448, 576, 960, 640, 448], SY = [-1216, 1664, 2304, 768, 448];
// seconds to a turn: going round, swaying as it goes, how wide, how tall, which way it leans, how much. The first two go round on
// one clock, on opposite sides, so the first keeps its own two for where the middle of it all drifts.
const TURN = [127, 97, 118, 67, 71, 83, -173, 61, -101, 79, -59, 73, 113, -53, 91, -67, 53, 61, -89, 47, 79, 59, -47, 53, 71, -43, -71, 51, 43, 47];
// the light of each lamp, from where it is lost to the lamp itself, and where each of the six stands, 1024ths of it
const ROSE = [0x000000, 0x120814, 0x482840, 0xa87470, 0xf4c4a0, 0xfff2e0];
const AMBER = [0x000000, 0x240a02, 0x7c2c08, 0xdc6010, 0xffa848, 0xffe6b8];
const BLUE = [0x000000, 0x000c20, 0x063866, 0x1478c0, 0x58b8f0, 0xd8f4ff];
const LAMP = [ROSE, AMBER, BLUE, ROSE, AMBER], STOP = [44, 84, 146, 234, 350, 512];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), s = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = s, SIN[i + 512] = -s;
}
// the sine of an angle in 65536ths of a turn
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

// What a glowing disc lays on a surface that faces it, Q12 of the light at the disc itself. Across by the square of how far out,
// 16ths of the square of its radius, and down by how far off, 8ths of its radius.
const QN = 193, HN = 33, LAY = new Int16Array(QN * HN);
for (let b = 0; b < HN; b++) for (let a = 0; a < QN; a++) {
  const q = a * 64, g = b * b * 16, s = q + g + 1024, d = root(s * s - 4096 * q);
  LAY[b * QN + a] = d ? 2048 - (((q + g - 1024) * 2048 / d) | 0) : 2048;
}
// each lamp's light by how much of it there is, in halves of 255: red and blue in one word, green in another
const RB = [], GR = [];
for (let k = 0; k < N; k++) {
  const rb = new Uint32Array(513), gr = new Uint16Array(513);
  for (let i = 0; i <= 512; i++) {
    let j = 0;
    while (j < 4 && i > STOP[j + 1]) j++;
    const f = clip(Math.floor(((i - STOP[j]) * 256) / (STOP[j + 1] - STOP[j])), 0, 256), a = LAMP[k][j], b = LAMP[k][j + 1];
    const c = (s) => (((a >> s) & 255) * (256 - f) + ((b >> s) & 255) * f) >> 7;
    rb[i] = c(16) * 65536 + c(0), gr[i] = c(8);
  }
  RB.push(rb), GR.push(gr);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) {
    params.st = { ph: new Uint32Array(N * PH), k: new Int32Array(4), want: new Int32Array(4), acc: 0, line: 0, pull: 0, hold: 0, rb: [], gr: [] };
    for (let i = 0; i < N * PH; i++) params.st.ph[i] = rnd32();
    for (let i = 0; i < N; i++) params.st.rb.push(new Uint32Array(GW * GH)), params.st.gr.push(new Uint16Array(GW * GH));
  }
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    s.want[i] = clip(Math.floor(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
    if (first) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.hold = 330;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function step(s) {
  for (let i = 0; i < N * PH; i++) s.ph[i] += (71582788 / TURN[i]) | 0;
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  // the pull into line, a spring that comes to rest without swinging past
  if (s.hold) s.hold--;
  s.pull += ((((s.hold ? 65536 : 0) - s.line) * 24) >> 14) - ((s.pull * 1254) >> 14);
  s.line += s.pull;
}

// where each disc is now, in 64ths of an LED, and how it leans: how much farther off it is for every LED across and up, Q12
function pose(s) {
  const D = [], k = [0, 1, 2, 3].map((i) => (s.k[i] + 128) >> 8), wave = (i, by) => (sin16(s.ph[i] >>> 16) * by) >> 14;
  const apart = k[0] < 0 ? 256 + ((k[0] * 192) >> 8) : 256 + ((k[0] * 90) >> 8), lift = 256 + ((k[2] * (k[2] < 0 ? 150 : 230)) >> 8), gap = 256 + ((k[2] * (k[2] < 0 ? 150 : 90)) >> 8);
  const tilt = 1900 + ((k[3] * (k[3] < 0 ? 1200 : 3200)) >> 8), free = 256 - ((s.line * 13) >> 12), out = (apart * free) >> 8;
  // They hurry past where they stand side by side and linger where one is over the other. The third keeps about a quarter of a turn
  // from the first two, so when they are side by side it is above them or below.
  const round = (o) => { const a = (s.ph[o] >>> 16) + wave(o + 1, 7000); return a + ((sin16(2 * a) * 3000) >> 14); }, pair = round(PH);
  const mx = wave(0, 192), my = wave(1, 384), AX = [], AY = [];
  for (let i = 0; i < N; i++) {
    const r = (RAD[i] * clip(k[1] - (i - 1) * 256, 0, 256)) >> 8;
    if (r < 96) break;
    const o = (i || 1) * PH, at = i === 2 ? pair + 16384 + wave(o, 6000) + wave(o + 1, 6000) : round(o), p = i * PH, way = (s.ph[p + 4] >>> 16) + wave(o + 1, 9000);
    const x = (i > 2 ? AX[i - 2] : mx) + ((cos16(at) * (SX[i] + wave(o + 2, SX[i] >> 2))) >> 14), y = (i > 2 ? AY[i - 2] : my) + ((sin16(at) * (SY[i] + wave(o + 3, SY[i] >> 2))) >> 14);
    AX[i] = x, AY[i] = y;
    const lean = (((tilt * (9000 + wave(p + 5, 7000))) >> 14) * free) >> 8, gx = (cos16(way) * lean) >> 14, gy = (sin16(way) * lean) >> 14;
    const g2 = gx * gx + gy * gy, r2 = (r * r) >> 8;
    D.push({
      x: 2048 + ((x * out) >> 8), y: 4096 + ((y * out) >> 8), r, z: (OFF[0] * lift + (OFF[i] - OFF[0]) * gap) >> 8, gx, gy,
      most: Math.floor((r * root(g2)) / root(16777216 + g2)), // how far its rim rises and dips
      far: 12 * r2, under: r > NEAR ? ((r - NEAR) * (r - NEAR)) >> 8 : 0, // past this its light is lost, and inside this nothing behind it is seen
      iq: Math.floor(1048576 / r2), ih: Math.floor(524288 / r), // to the steps of the table
    });
  }
  return D;
}

// The light on the wall (on is -1) or on the face of a disc: each lamp in front of it, less what the discs between keep off
function lay(s, D, on) {
  const rb = s.rb[on + 1], gr = s.gr[on + 1], n = D.length, f = on < 0 ? { x: 0, y: 0, r: 0, z: 0, gx: 0, gy: 0, most: 0 } : D[on];
  const x0 = on < 0 ? 0 : clip((f.x - f.r - 32) >> 7, 0, GW - 1), x1 = on < 0 ? GW - 1 : clip(((f.x + f.r + 32) >> 7) + 1, 0, GW - 1);
  const y0 = on < 0 ? 0 : clip((f.y - f.r - 32) >> 7, 0, GH - 1), y1 = on < 0 ? GH - 1 : clip(((f.y + f.r + 32) >> 7) + 1, 0, GH - 1);
  // the discs between: where the line from a place to a lamp goes through each, and how soft that makes its edge
  const B = [];
  for (let i = on + 1; i < n; i++) {
    const d = D[i], b = [];
    for (let j = on + 1; j < i; j++) {
      const e = D[j], u = clip(Math.floor(((e.z - f.z) * 256) / (d.z - f.z)), 0, 256), k = Math.floor(4194304 / ((e.r * (((d.r * u) >> 8) + 64)) >> 6));
      b.push({ u: 256 - u, x: ((d.x * u) >> 8) - e.x, y: ((d.y * u) >> 8) - e.y, r2: (e.r * e.r) >> 6, k, lim: Math.floor(540672 / k) + 1 });
    }
    B.push(b);
  }
  const Q = new Int32Array(N), Z = new Int32Array(N);
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
    const X = gx * 128, Y = gy * 128, at = gy * GW + gx;
    let c = 0, g = 0, hid = false;
    for (let i = on + 1; i < n && !hid; i++) {
      const d = D[i], dx = X - d.x, dy = Y - d.y, dz = (dx * d.gx + dy * d.gy) >> 12;
      Q[i] = (dx * dx + dy * dy + dz * dz) >> 8, Z[i] = dz;
      hid = Q[i] < d.under;
    }
    if (!hid) {
      const base = f.z + clip(((X - f.x) * f.gx + (Y - f.y) * f.gy) >> 12, -f.most, f.most);
      for (let i = on + 1; i < n; i++) {
        const d = D[i];
        if (Q[i] >= d.far) continue;
        const q = (Q[i] * d.iq) >> 8, h = Math.min(8191, (clip(d.z + clip(Z[i], -d.most, d.most) - base, CLOSE, 16384) * d.ih) >> 8);
        const u = q & 255, w = h & 255, o = (h >> 8) * QN + (q >> 8);
        let v = (((LAY[o] * (256 - u) + LAY[o + 1] * u) >> 8) * (256 - w) + ((LAY[o + QN] * (256 - u) + LAY[o + QN + 1] * u) >> 8) * w) >> 8;
        for (const e of B[i - on - 1]) {
          const ex = ((X * e.u) >> 8) + e.x, ey = ((Y * e.u) >> 8) + e.y, m = (e.r2 - ((ex * ex + ey * ey) >> 6)) >> 4;
          v = (v * (256 - clip(128 + ((clip(m, -e.lim, e.lim) * e.k) >> 12), 0, 256))) >> 8;
        }
        const t = Math.min(512, v >> 2);
        c += RB[i][t], g += GR[i][t];
      }
    }
    rb[at] = c, gr[at] = g;
  }
}

export function draw(display, params) {
  const s = params.st, D = pose(s), n = D.length;
  for (let on = -1; on < n - 1; on++) lay(s, D, on);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 64 + 32, Y = y * 64 + 32;
    let see = 256, r = 0, g = 0, b = 0;
    // from the front back, until something covers this LED; an edge covers it in part
    for (let i = n - 1; i >= -1 && see; i--) {
      let part = see;
      if (i >= 0) {
        const d = D[i], dx = X - d.x, dy = Y - d.y, dz = (dx * d.gx + dy * d.gy) >> 12, e = d.r * d.r - (dx * dx + dy * dy + dz * dz) + 64 * d.r;
        if (e <= 0) continue;
        if (e < 128 * d.r) part = (see * Math.floor((e * 2) / d.r)) >> 8;
      }
      see -= part;
      if (i === n - 1) continue; // the face of the nearest is black
      const k = (y >> 1) * GW + (x >> 1), a = k + (x & 1) + (y & 1) * GW, m = k + 1 - (x & 1) + (y & 1) * GW, o = k + (x & 1) + (1 - (y & 1)) * GW, z = k + 1 - (x & 1) + (1 - (y & 1)) * GW;
      const rb = s.rb[i + 1], gr = s.gr[i + 1], c = 9 * rb[a] + 3 * (rb[m] + rb[o]) + rb[z];
      r += (c >>> 16) * part, b += (c & 65535) * part, g += (9 * gr[a] + 3 * (gr[m] + gr[o]) + gr[z]) * part;
    }
    r >>= 13, g >>= 13, b >>= 13;
    const m = Math.max(r, g, b);
    if (m < 10) continue;
    if (m > 255) { // where two lamps add up to more than an LED has, it keeps their colour and the rest goes to white
      const c = Math.floor(16711680 / m), o = (Math.min(255, m - 255) * 220) >> 8;
      r = (r * c) >> 16, g = (g * c) >> 16, b = (b * c) >> 16;
      r += ((255 - r) * o) >> 8, g += ((250 - g) * o) >> 8, b += ((228 - b) * o) >> 8;
    }
    display.setPixel(x, y, r, g, b);
  }
}
