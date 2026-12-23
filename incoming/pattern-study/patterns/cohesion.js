// ===== Patternflow pattern =====
// Title:   Cohesion
// Family:  liquidmetal
// Idea:    A liquid with no weight hangs in the dark, lit rose from one side and blue from the other. Something slow pulls it long; the waist thins to a thread, the thread lets go and leaves a bead behind, and then the pieces drift back and close over one another.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 681; the liquid is 96 particles under double density relaxation (Clavet, Beaudoin and Poulin 2005), whose near pressure stands in for surface tension, and its roundness is a Poisson equation solved over its outline
// Round:   681
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Sway=0..4, Turn=-1..1, Edge=-1..1
//
// Knob 1: Part. How far it comes apart. At -1 it stays one whole drop; at 0 it is drawn to a thread, breaks in two or three and closes again; at 1 it hangs as a chain of beads.
// Knob 2: Sway. How much the pull wanders from side to side. At 0 it is drawn straight; at 2 it leans and bends; at 4 it swings through an S.
// Knob 3: Turn. Which way it is pulled. At -1 from side to side; at 0 up and down; at 1 the pull goes round and round and the drop turns with it.
// Knob 4: Edge. Where the two lights stand. At -1 behind it, so only a thin edge burns round a black body; at 0 to its sides; at 1 in front, and it is lit through.
// Buttons: K1 tap bursts it into six beads that hang apart, then drift back and close into one.

const W = 64, H = 128;
const N = 96; // particles
const X = 32, Y = 64; // the grid the outline and the thickness are kept on, a cell two LEDs
const TICK = 16667; // microseconds, 60 ticks a second
const NEAR = 484; // squared distances told apart, to 11 LEDs, in quarters of an LED squared
const PAIRS = 2600;

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// What two particles are to one another at a distance: how much each adds to the other's density and near density, Q12, and how
// far a unit of each pressure moves them along the line between them, Q12 over the distance in 256ths.
const D2 = new Int32Array(NEAR), D3 = new Int32Array(NEAR), M1 = new Int32Array(NEAR), M2 = new Int32Array(NEAR);
for (let i = 0; i < NEAR; i++) {
  const l = root((2 * i + 1) * 8192), w = 4096 - Math.floor((l * 4096) / 2816);
  D2[i] = (w * w) >> 12;
  D3[i] = (D2[i] * w) >> 12;
  M1[i] = Math.floor((w * 256) / l);
  M2[i] = Math.floor((D2[i] * 256) / l);
}
const LUMP = new Int32Array(401); // what a particle adds to the outline, Q10, by the square of the distance to it, to 5 cells
for (let i = 0; i < 400; i++) {
  const q = 1024 - Math.floor(((2 * i + 1) * 1024) / 800);
  LUMP[i] = (((q * q) >> 10) * q) >> 10;
}
const RS = new Int32Array(2048); // 2 to the 20th over a root: 1024 fine steps, then 1024 coarse
for (let i = 0; i < 1024; i++) {
  RS[i] = Math.floor(1048576 / root(i * 512 + 256));
  RS[i + 1024] = Math.floor(1048576 / root(i * 16384 + 8192));
}
const UP = new Int32Array(1025); // how far a face turns to the front, Q12, from the square of how far it turns away
for (let i = 0; i <= 1024; i++) UP[i] = root((1024 - i) * 16384);
// The lights, ten bits a channel so that four add without a carry, by the cosine in 512ths.
const pack = (r, g, b) => r * 1048576 + g * 1024 + b;
const ROSE = new Int32Array(513), BLUE = new Int32Array(513), RIM = new Int32Array(513), SPOT = new Int32Array(513);
(function () {
  const pw = (c, n) => {
    let v = 65536;
    for (let i = 0; i < n; i++) v = Math.floor((v * c) / 512);
    return v;
  };
  const lit = (v, r, g, b) => pack((v * r) >> 16, (v * g) >> 16, (v * b) >> 16);
  for (let c = 0; c <= 512; c++) {
    ROSE[c] = lit(pw(c, 2), 240, 145, 140);
    BLUE[c] = lit(pw(c, 3), 30, 120, 150);
    RIM[c] = lit(pw(512 - c, 2), 100, 75, 110);
    SPOT[c] = lit(pw(c, 48), 150, 150, 140);
  }
})();

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}

function newState() {
  const a = (n) => new Int32Array(n);
  return { x: a(N), y: a(N), vx: a(N), vy: a(N), rho: a(N), near: a(N), who: a(N), tx: a(6), ty: a(6), pi: a(PAIRS), pj: a(PAIRS), pk: a(PAIRS), pdx: a(PAIRS), pdy: a(PAIRS), f: a(X * Y), m: a(X * Y), h: a(X * Y), gx: a(X * Y), gy: a(X * Y), ph: new Uint32Array(8), rs: 1, acc: 0, apart: 0, k1: 0, k2: 512, k3: 0, k4: 0 };
}

// The liquid flies into six: the particles nearest each of six far apart places go together, the highest to the highest perch.
function burst(s) {
  const { x, y, who, tx, ty } = s, seat = [rnd(s, N)];
  const d2 = (i, j) => {
    const dx = (x[i] - x[j]) >> 8, dy = (y[i] - y[j]) >> 8;
    return dx * dx + dy * dy;
  };
  while (seat.length < 6) {
    let best = 0, far = -1;
    for (let i = 0; i < N; i++) {
      let d = 0x7fffffff;
      for (const j of seat) d = Math.min(d, d2(i, j));
      if (d > far) far = d, best = i;
    }
    seat.push(best);
  }
  for (let a = 1; a < 6; a++) for (let b = a; b > 0 && y[seat[b]] < y[seat[b - 1]]; b--) {
    const t = seat[b];
    seat[b] = seat[b - 1], seat[b - 1] = t;
  }
  for (let i = 0; i < N; i++) {
    let d = 0x7fffffff;
    for (let k = 0; k < 6; k++) {
      const e = d2(i, seat[k]);
      if (e < d) d = e, who[i] = k;
    }
  }
  const side = rnd(s, 2);
  for (let k = 0; k < 6; k++) {
    tx[k] = (((k + side) & 1 ? 46 : 18) * 256 + rnd(s, 1537) - 768) * 256;
    ty[k] = ((14 + 20 * k) * 256 + rnd(s, 2049) - 1024) * 256;
  }
  s.apart = 200;
}

function step(s) {
  const { x, y, vx, vy, rho, near, ph, who, tx, ty, pi, pj, pk, pdx, pdy } = s;
  ph[0] += 2900000, ph[1] += 1640000, ph[2] += 2300000, ph[3] += 1130000, ph[4] += 830000, ph[5] += 1471000;
  const at = (k) => sin(ph[k] >>> 16);
  // out when it is over nothing, in when under
  const pull = at(0) + ((at(1) * 9011) >> 14) + s.k1 * 64, sway = s.k2;
  const gain = pull > 0 ? (Math.min(16384, (pull * 23) >> 4) * 489) >> 14 : (Math.max(pull, -24576) * 932) >> 14;
  const turn = s.k3 < 0 ? -s.k3 * 64 : 0;
  if (s.k3 > 24) ph[6] += (s.k3 - 24) * 22000;
  const angle = turn + (ph[6] >>> 16) + ((at(4) * sway * 5) >> 14);
  const ax = sin(angle), ay = sin(angle + 16384);
  const span = 11776 - ((Math.abs(ax) * 6144) >> 14); // how far out it may be pulled, less when it lies across
  const cx = 8192 + ((at(3) * sway) >> 15), cy = 16384 + ((at(5) * 1200) >> 14), bend = sway * 3, wave = ph[2] >>> 16;
  const held = Math.min(256, s.apart * 4);
  for (let i = 0; i < N; i++) {
    const rx = (x[i] >> 8) - cx, ry = (y[i] >> 8) - cy;
    const u = (rx * ax + ry * ay) >> 14, v = (rx * ay - ry * ax) >> 14, off = u < 0 ? -u : u;
    let du, dv;
    if (gain > 0) du = (((u * gain) >> 8) * clip((span - off) >> 4, -256, 256)) >> 14;
    else du = (u * gain) >> 14;
    if (off > span) du -= ((u < 0 ? off - span : span - off) * -3500) >> 14;
    const lean = (((bend * sin(((u * 91) >> 6) + wave)) >> 14) * Math.min(256, 76 + (off >> 5))) >> 8;
    dv = ((lean - v) * 1049) >> 14;
    let fx = (du * ax + dv * ay) >> 14, fy = (du * ay - dv * ax) >> 14;
    if (held) {
      const k = who[i], hx = ((tx[k] - x[i]) >> 8) * 5 >> 3, hy = ((ty[k] - y[i]) >> 8) * 5 >> 3;
      fx += ((hx - fx) * held) >> 8, fy += ((hy - fy) * held) >> 8;
    }
    vx[i] += fx - ((vx[i] * 230) >> 14), vy[i] += fy - ((vy[i] * 230) >> 14);
    x[i] += vx[i], y[i] += vy[i];
    rho[i] = 0, near[i] = 0;
  }
  if (s.apart) s.apart--;
  // every pair near enough to feel one another, and how crowded each particle is
  let n = 0;
  for (let i = 0; i < N; i++) {
    const xi = x[i], yi = y[i];
    for (let j = i + 1; j < N; j++) {
      const dy = (y[j] - yi) >> 8;
      if (dy > 2815 || dy < -2815) continue;
      const dx = (x[j] - xi) >> 8;
      if (dx > 2815 || dx < -2815) continue;
      const k = (dx * dx + dy * dy) >> 14;
      if (k >= NEAR || n >= PAIRS) continue;
      rho[i] += D2[k], rho[j] += D2[k], near[i] += D3[k], near[j] += D3[k];
      pi[n] = i, pj[n] = j, pk[n] = k, pdx[n] = dx, pdy[n++] = dy;
    }
  }
  for (let i = 0; i < N; i++) rho[i] = ((rho[i] - 11059) * 98) >> 10, near[i] = (near[i] * 118) >> 10;
  // too crowded pushes them apart, too few draws them together, and the near pressure keeps them from closing
  for (let p = 0; p < n; p++) {
    const i = pi[p], j = pj[p], k = pk[p], d = (rho[i] + rho[j]) * M1[k] + (near[i] + near[j]) * M2[k];
    const a = ((d >> 6) * pdx[p]) >> 14, b = ((d >> 6) * pdy[p]) >> 14;
    x[i] -= a, vx[i] -= a, y[i] -= b, vy[i] -= b;
    x[j] += a, vx[j] += a, y[j] += b, vy[j] += b;
  }
}

// The outline, and how thick the liquid stands behind it: a Poisson equation, sagging nowhere, zero at the edge. It starts from
// the thickness it had a frame ago, so a few sweeps a frame are enough.
function fill(s, sweeps) {
  const { x, y, f, m, h } = s;
  f.fill(0);
  for (let i = 0; i < N; i++) {
    const a = (x[i] >> 9) - 64, b = (y[i] >> 9) - 64; // the place in 256ths of a cell
    const u0 = Math.max(0, (a - 1024) >> 8), u1 = Math.min(X - 1, (a + 1280) >> 8), v0 = Math.max(0, (b - 1024) >> 8), v1 = Math.min(Y - 1, (b + 1280) >> 8);
    for (let v = v0; v <= v1; v++) {
      const dv = v * 256 - b;
      for (let u = u0; u <= u1; u++) {
        const du = u * 256 - a, k = (du * du + dv * dv) >> 12;
        if (k < 400) f[v * X + u] += LUMP[k];
      }
    }
  }
  for (let c = 0; c < X * Y; c++) {
    m[c] = clip(((f[c] - 768) * 563) >> 10, 0, 256);
    if (!m[c]) h[c] = 0;
  }
  for (let k = 0; k < sweeps; k++) for (let v = 1; v < Y - 1; v++) for (let u = 1, c = v * X + 1; u < X - 1; u++, c++) {
    if (!m[c]) continue;
    const t = ((((h[c - 1] + h[c + 1] + h[c - X] + h[c + X]) >> 2) + 1024) * m[c]) >> 8;
    h[c] = Math.max(0, h[c] + (((t - h[c]) * 3) >> 1));
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 6; i++) s.ph[i] = rnd(s, 65536) * 65536;
    for (let i = 0; i < N; i++) s.x[i] = (20 * 256 + rnd(s, 6144)) * 256, s.y[i] = (40 * 256 + rnd(s, 12288)) * 256;
    for (let i = 0; i < 400; i++) step(s);
    fill(s, 80);
  }
  if (input && input.btnPressed && input.btnPressed[0]) burst(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  fill(s, 6);
}

export function draw(display, params) {
  const s = params.st, { f, h, gx, gy } = s;
  for (let v = 1; v < Y - 1; v++) for (let u = 1, c = v * X + 1; u < X - 1; u++, c++) gx[c] = (h[c - 1] - h[c + 1]) >> 4, gy[c] = (h[c - X] - h[c + X]) >> 4;
  // the two lights, as directions in Q12
  const L = [-2540, -2540, 1966], M = [2950, 2376, 1556], S = [-1843, -1638, 3277];
  const mid = (F, a, b, p, q) => ((F[b + a] * p + F[b + a + 1] * (4 - p)) * q + (F[b + X + a] * p + F[b + X + a + 1] * (4 - p)) * (4 - q)) >> 4;
  for (let j = 1; j < H - 1; j++) {
    const v = (j - 1) >> 1, q = j & 1 ? 3 : 1, b = v * X;
    for (let i = 1; i < W - 1; i++) {
      const a = (i - 1) >> 1, p = i & 1 ? 3 : 1;
      const e = Math.min(256, ((mid(f, a, b, p, q) - 973) * 3) >> 2);
      if (e <= 0) continue;
      const x = mid(gx, a, b, p, q), y = mid(gy, a, b, p, q), z = mid(h, a, b, p, q);
      const l = x * x + y * y + z * 16, r = l < 524288 ? RS[l >> 9] : RS[1024 + Math.min(1023, l >> 14)];
      const nx = clip((x * r) >> 8, -4096, 4096), ny = clip((y * r) >> 8, -4096, 4096), nz = UP[Math.min(1024, (nx * nx + ny * ny) >> 14)];
      const dot = (V) => clip((nx * V[0] + ny * V[1] + nz * V[2]) >> 15, 0, 512);
      const c = ROSE[dot(L)] + BLUE[dot(M)] + SPOT[dot(S)] + RIM[nz >> 3];
      display.setPixel(i, j, (Math.min(255, c >> 20) * e) >> 8, (Math.min(255, (c >> 10) & 1023) * e) >> 8, (Math.min(255, c & 1023) * e) >> 8);
    }
  }
}
