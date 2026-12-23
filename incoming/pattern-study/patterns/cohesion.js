// ===== Patternflow pattern =====
// Title:   Cohesion
// Family:  liquidmetal
// Idea:    A liquid with no weight hangs in the dark, wine dark, lit peach from one side. Something slow pulls it long; the waist thins to a thread, the thread lets go and leaves a bead behind, and then the pieces drift back and close over one another.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 681; the liquid is 96 particles under double density relaxation (Clavet, Beaudoin and Poulin 2005), whose near pressure stands in for surface tension, and its roundness is a Poisson equation solved over its outline
// Round:   681
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Sway=0..4, Waist=-1..1, Edge=-1..1
//
// Knob 1: Part. How many it comes apart into. At -1 it stays one whole drop; at 0 it is drawn to a thread and breaks where it is thinnest; from there to 1 it parts into three, four, five and six beads.
// Knob 2: Sway. How much the pull wanders from side to side. At 0 it is drawn straight; at 2 it leans and bends; at 4 it swings through an S.
// Knob 3: Waist. Where it thins. At -1 near the top, a small drop leaving a large one below; at 0 about the middle; at 1 near the bottom.
// Knob 4: Edge. Where the light stands. At -1 behind it, a crescent burning on the edge of a dark body; at 0 to one side; at 1 in front, and it is lit through.
// Buttons: K1 tap bursts it into six beads that hang apart, then drift back and close into one.

const W = 64, H = 128;
const N = 96; // particles
const X = 32, Y = 64; // the grid the outline and the thickness are kept on, a cell two LEDs
const TICK = 45000; // microseconds, 22 ticks a second, drawn as a straight line from one to the next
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
const LUMP = new Int32Array(577); // what a particle adds to the outline, Q10, by the square of the distance to it, to 6 cells
for (let i = 0; i < 576; i++) {
  const q = 1024 - Math.floor(((2 * i + 1) * 1024) / 1152);
  LUMP[i] = (((q * q) >> 10) * q * 5) >> 13;
}
const RS = new Int32Array(2048); // one over a root, Q20: 1024 fine steps, then 1024 coarse
for (let i = 0; i < 1024; i++) {
  RS[i] = Math.floor(2097152 / root(i * 512 + 256));
  RS[i + 1024] = Math.floor(2097152 / root(i * 16384 + 8192));
}
const UP = new Int32Array(1025); // how far a face turns to the front, Q12, from the square of how far it turns away
for (let i = 0; i <= 1024; i++) UP[i] = root((1024 - i) * 16384);
// The lights, ten bits a channel so that three add without a carry, by the cosine in 512ths: the lamp, which reaches a little
// past square on, the liquid's own colour, brightest beside the lamp's edge and sinking where it faces away, and the rim.
const pack = (r, g, b) => r * 1048576 + g * 1024 + b;
const GLOW = 700, LAMP = new Int32Array(2 * GLOW), WINE = new Int32Array(2 * GLOW), RIM = new Int32Array(513);
const paint = (edge) => {
  const pw = (c, n) => {
    let v = 65536;
    for (let i = 0; i < n; i++) v = Math.floor((v * c) / 512);
    return v;
  };
  // a near light can pass full strength, so its curve rounds over instead of being cut off flat
  const curve = (c, n) => {
    const v = pw(c, n);
    return Math.floor((v * 768) / (65536 + 2 * v)) << 8;
  };
  const lit = (v, r, g, b) => pack((v * r) >> 16, (v * g) >> 16, (v * b) >> 16);
  const g = edge < 0 ? 256 - edge : 256, own = edge < 0 ? 256 + (edge >> 1) : 256;
  for (let i = 0; i < 2 * GLOW; i++) {
    const c = i - GLOW, front = Math.max(0, c), wrap = Math.max(0, (c + 512) >> 1);
    LAMP[i] = lit((curve(front, 3) * g) >> 8, 212, 152, 112);
    WINE[i] = lit((((curve(wrap, 2) * (512 - ((front * 110) >> 8))) >> 9) * own) >> 8, 150, 46, 116);
  }
  for (let c = 0; c <= 512; c++) RIM[c] = lit(pw(512 - c, 3), 44, 40, 116);
};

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
  return { x: a(N), y: a(N), vx: a(N), vy: a(N), rho: a(N), near: a(N), who: a(N), tx: a(6), ty: a(6), pi: a(PAIRS), pj: a(PAIRS), pk: a(PAIRS), pdx: a(PAIRS), pdy: a(PAIRS), f: a(X * Y), m: a(X * Y), h: a(X * Y), gx: a(X * Y), gy: a(X * Y), ph: new Uint32Array(8), rs: 1, acc: 0, apart: 0, n: 0, k1: 0, k2: 512, k3: 0, k4: 0, lit: -999, idle: false, neck: false };
}

// The liquid is shared out into n: the particles nearest each of n far apart places go together, the highest to the highest perch.
function part(s, n) {
  const { x, y, who, tx, ty } = s, seat = [rnd(s, N)];
  const d2 = (i, j) => {
    const dx = (x[i] - x[j]) >> 8, dy = (y[i] - y[j]) >> 8;
    return dx * dx + dy * dy;
  };
  while (seat.length < n) {
    let best = 0, far = -1;
    for (let i = 0; i < N; i++) {
      let d = 0x7fffffff;
      for (const j of seat) d = Math.min(d, d2(i, j));
      if (d > far) far = d, best = i;
    }
    seat.push(best);
  }
  for (let a = 1; a < n; a++) for (let b = a; b > 0 && y[seat[b]] < y[seat[b - 1]]; b--) {
    const t = seat[b];
    seat[b] = seat[b - 1], seat[b - 1] = t;
  }
  for (let i = 0; i < N; i++) {
    let d = 0x7fffffff;
    for (let k = 0; k < n; k++) {
      const e = d2(i, seat[k]);
      if (e < d) d = e, who[i] = k;
    }
  }
  const side = rnd(s, 2), far = 8192 + n * 768, step = Math.floor((2 * far) / (n - 1));
  for (let k = 0; k < n; k++) {
    tx[k] = 8192 + ((k + side) & 1 ? 1 : -1) * (1280 + n * 384) + rnd(s, 1537) - 768;
    ty[k] = 16384 - far + k * step + rnd(s, 2049) - 1024;
  }
  s.n = n;
}

function step(s) {
  const { x, y, vx, vy, rho, near, ph, who, tx, ty, pi, pj, pk, pdx, pdy } = s;
  ph[0] += s.idle ? 11200000 : 4200000, ph[1] += s.idle ? 6200000 : 2420000, ph[2] += 14600000, ph[3] += 1820000, ph[4] += 1340000, ph[5] += 2380000, ph[6] += 2020000, ph[7] += 706000;
  const at = (k) => sin(ph[k] >>> 16);
  // out when it is over nothing, in when under
  const pull = at(0) + ((at(1) * 9011) >> 14) + ((at(2) * 5000) >> 14) + 3300 + (s.k1 < 0 ? s.k1 * 72 : 0), sway = s.k2;
  const gain = pull > 0 ? (Math.min(16384, (pull * 23) >> 4) * (s.neck ? 4200 : 2560)) >> 14 : ((Math.max(pull, -9000) - 2600) * 3200) >> 14;
  // K1 past the middle: each time it is pulled out it is shared into more than two
  const more = s.k1 > 24 ? 3 + ((s.k1 - 25) >> 6) : 0;
  if (!s.apart) {
    if (!more || pull < 0) s.n = 0;
    else if (s.n !== more) part(s, more);
  }
  const held = s.apart ? Math.min(256, s.apart * 8) : s.n ? Math.min(256, pull >> 4) : 0;
  const angle = (at(4) * sway * 3) >> 14, waist = s.k3 * 32 + ((at(6) * 2300) >> 14); // the place it thins at, in 256ths of an LED up or down the pull
  const ax = sin(angle), ay = sin(angle + 16384);
  const cx = 8192 + ((at(3) * sway * 3) >> 15), cy = 16384 + ((at(5) * clip(5000 - pull, 600, 4200)) >> 14), bend = sway * 2, wave = (ph[2] >>> 18) + (ph[3] >>> 16);
  let far = 0, thin = 0;
  for (let i = 0; i < N; i++) {
    const rx = (x[i] >> 8) - cx, ry = (y[i] >> 8) - cy;
    const u = (rx * ax + ry * ay) >> 14, v = (rx * ay - ry * ax) >> 14, off = u < 0 ? -u : u;
    if (off > 6400) far++;
    if (u - waist < 1280 && waist - u < 1280) thin++;
    let du, dv;
    if (gain > 0) du = ((((u - waist + clip(u - waist, -3072, 3072)) * gain) >> 8) * clip((9984 - off) >> 5, -256, 256)) >> 14;
    else du = (clip(u, -3072, 3072) * gain) >> 14;
    const lean = (((bend * sin(((u * 91) >> 6) + wave)) >> 14) * Math.min(256, 76 + (off >> 5))) >> 8;
    dv = ((lean - v) * 2720) >> 14;
    let fx = (du * ax + dv * ay) >> 14, fy = (du * ay - dv * ax) >> 14;
    if (held) {
      const k = who[i], hx = ((tx[k] + ((sin(wave + k * 17000) * 900) >> 14) - (x[i] >> 8)) * 320 - vx[i] * 32) >> 8, hy = ((ty[k] + ((sin(wave + k * 23000) * 700) >> 14) - (y[i] >> 8)) * 320 - vy[i] * 32) >> 8;
      fx += ((hx - fx) * held) >> 8, fy += ((hy - fy) * held) >> 8;
    }
    const ex = rx + cx - 8192, ey = ry + cy - 16384; // and nothing leaves the panel
    if (ex > 5632 || ex < -5632) fx += (ex < 0 ? -5632 : 5632) - ex;
    if (ey > 13824 || ey < -13824) fy += (ey < 0 ? -13824 : 13824) - ey;
    vx[i] += fx - ((vx[i] * 457) >> 14), vy[i] += fy - ((vy[i] * 457) >> 14);
    x[i] += vx[i], y[i] += vy[i];
    rho[i] = 0, near[i] = 0;
  }
  s.neck = pull > 0 && thin > 0 && thin < 7; // a thread is pulled harder, or it would hang there
  s.idle = pull > 0 ? (s.n ? held === 256 : !thin) : !far; // come apart, or whole and round: the pull turns sooner
  if (s.apart) s.apart--;
  // kept in order of height, so that a particle need only look as far down the list as it can feel
  for (let i = 1; i < N; i++) {
    const a = x[i], b = y[i], c = vx[i], d = vy[i], e = who[i];
    let j = i;
    for (; j > 0 && y[j - 1] > b; j--) x[j] = x[j - 1], y[j] = y[j - 1], vx[j] = vx[j - 1], vy[j] = vy[j - 1], who[j] = who[j - 1];
    x[j] = a, y[j] = b, vx[j] = c, vy[j] = d, who[j] = e;
  }
  // every pair near enough to feel one another, and how crowded each particle is
  let n = 0;
  for (let i = 0; i < N; i++) {
    const xi = x[i], yi = y[i];
    for (let j = i + 1; j < N; j++) {
      const dy = (y[j] - yi) >> 8;
      if (dy > 2815) break;
      const dx = (x[j] - xi) >> 8;
      if (dx > 2815 || dx < -2815) continue;
      const k = (dx * dx + dy * dy) >> 14;
      if (k >= NEAR || n >= PAIRS) continue;
      rho[i] += D2[k], rho[j] += D2[k], near[i] += D3[k], near[j] += D3[k];
      pi[n] = i, pj[n] = j, pk[n] = k, pdx[n] = dx, pdy[n++] = dy;
    }
  }
  for (let i = 0; i < N; i++) rho[i] = ((rho[i] - 11059) * 704) >> 10, near[i] = (near[i] * 840) >> 10;
  // too crowded pushes them apart, too few draws them together, and the near pressure keeps them from closing
  for (let p = 0; p < n; p++) {
    const i = pi[p], j = pj[p], k = pk[p], d = (rho[i] + rho[j]) * M1[k] + (near[i] + near[j]) * M2[k];
    const a = ((d >> 6) * pdx[p]) >> 14, b = ((d >> 6) * pdy[p]) >> 14;
    x[i] -= a, vx[i] -= a, y[i] -= b, vy[i] -= b;
    x[j] += a, vx[j] += a, y[j] += b, vy[j] += b;
  }
}

// The outline, and how thick the liquid stands behind it: a Poisson equation, sagging nowhere, zero at the edge. It starts from
// the thickness it had a frame ago, and does every other cell and then the rest, so three sweeps a frame are enough.
function fill(s, sweeps) {
  const { x, y, vx, vy, f, m, h } = s, ago = Math.floor(((TICK - s.acc) * 256) / TICK);
  f.fill(0);
  for (let i = 0; i < N; i++) {
    const a = ((x[i] - ((vx[i] >> 8) * ago)) >> 9) - 64, b = ((y[i] - ((vy[i] >> 8) * ago)) >> 9) - 64; // the place in 256ths of a cell
    const u0 = Math.max(0, (a - 1280) >> 8), u1 = Math.min(X - 1, (a + 1536) >> 8), v0 = Math.max(0, (b - 1280) >> 8), v1 = Math.min(Y - 1, (b + 1536) >> 8);
    for (let v = v0; v <= v1; v++) {
      const dv = v * 256 - b;
      for (let u = u0; u <= u1; u++) {
        const du = u * 256 - a, k = (du * du + dv * dv) >> 12;
        if (k < 576) f[v * X + u] += LUMP[k];
      }
    }
  }
  for (let c = 0; c < X * Y; c++) {
    m[c] = clip(((f[c] - 768) * 563) >> 10, 0, 256);
    if (!m[c]) h[c] = 0;
  }
  for (let k = 0; k < 2 * sweeps; k++) for (let v = 1; v < Y - 1; v++) for (let u = 1 + ((v + k) & 1), c = v * X + u; u < X - 1; u += 2, c += 2) {
    if (!m[c]) continue;
    const t = ((((h[c - 1] + h[c + 1] + h[c - X] + h[c + X]) >> 2) + 1024) * m[c]) >> 8;
    h[c] = Math.max(0, h[c] + (((t - h[c]) * 7) >> 2));
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 8; i++) s.ph[i] = rnd(s, 65536) * 65536;
    for (let i = 0; i < N; i++) s.x[i] = (20 * 256 + rnd(s, 6144)) * 256, s.y[i] = (40 * 256 + rnd(s, 12288)) * 256;
    for (let i = 0; i < 200; i++) step(s);
    fill(s, 40);
  }
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (input && input.btnPressed && input.btnPressed[0]) {
    part(s, 6);
    s.apart = 135;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  fill(s, 3);
}

export function draw(display, params) {
  const s = params.st, { f, h, gx, gy } = s;
  for (let v = 1; v < Y - 1; v++) for (let u = 1, c = v * X + 1; u < X - 1; u++, c++) gx[c] = clip((h[c - 1] - h[c + 1]) >> 5, -2047, 2047), gy[c] = clip((h[c - X] - h[c + X]) >> 5, -2047, 2047);
  if (s.k4 !== s.lit) paint(s.lit = s.k4);
  // the two lights, as directions in Q12 from the middle of the panel. They stand near, so each drop is lit from its own side, and go round once in four and a half minutes
  const roll = s.ph[7] >>> 16, up = s.k4 < 0 ? s.k4 * 34 : s.k4 * 18;
  const aim = (a, e) => [(sin(a) * sin(e + 16384)) >> 16, (sin(a + 16384) * sin(e + 16384)) >> 16, sin(e) >> 2];
  const L = aim(roll + 32768, 5200 + up), M = aim(roll + 1400, 4000 + Math.max(0, up));
  const mid = (F, a, b, p, q) => ((F[b + a] * p + F[b + a + 1] * (4 - p)) * q + (F[b + X + a] * p + F[b + X + a + 1] * (4 - p)) * (4 - q)) >> 4;
  for (let j = 1; j < H - 1; j++) {
    const v = (j - 1) >> 1, q = j & 1 ? 3 : 1, b = v * X;
    for (let i = 1; i < W - 1; i++) {
      const a = (i - 1) >> 1, p = i & 1 ? 3 : 1;
      const e = Math.min(256, (mid(f, a, b, p, q) - 900) >> 1);
      if (e <= 0) continue;
      const x = mid(gx, a, b, p, q), y = mid(gy, a, b, p, q), z = mid(h, a, b, p, q) >> 2;
      const l = Math.max(2048, x * x + y * y + z * 16), r = l < 131072 ? RS[l >> 7] : RS[1024 + Math.min(1023, l >> 12)];
      const nx = (x * r) >> 8, ny = (y * r) >> 8, nz = UP[Math.min(1024, (nx * nx + ny * ny) >> 14)];
      const dot = (V) => clip((nx * (V[0] - (i - 32) * 22) + ny * (V[1] - (j - 64) * 12) + nz * V[2]) >> 15, -GLOW, GLOW - 1) + GLOW;
      const c = LAMP[dot(L)] + WINE[dot(M)] + RIM[nz >> 3];
      display.setPixel(i, j, (Math.min(255, c >> 20) * e) >> 8, (Math.min(255, (c >> 10) & 1023) * e) >> 8, (Math.min(255, c & 1023) * e) >> 8);
    }
  }
}
