// ===== Patternflow pattern =====
// Title:   Headlong
// Family:  particle
// Fabric:  swarm
// Idea:    A swarm of bright heads rushes along shared currents, each drawing a streak behind it, teal in one current and green in the next, and the currents squeeze together, fan out and split round black water.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 694; particles carried by a flow along the contours of a warped phase field and pulled to tracks beside its bands, drawn as streaks in a buffer that fades
// Round:   694
// ===============================
// @matrix 64x128
// @knobs Law=-1..1, Tail=0..4, Corner=-1..1, Many=-1..1
//
// Knob 1: Law. What the currents obey. At -1 they are straight lanes, one up and the next down; at 0 they wander; at 1 everything is drawn into one whirlpool.
// Knob 2: Tail. How long a streak lasts. At 0 only the heads are left, marching in file; at 2 they draw streaks; at 4 the currents run together into ropes of light.
// Knob 3: Corner. How a current turns. At -1 the swarm runs a circuit of straight wires and right angles; at 0 it bends; at 1 every current curls up into eddies.
// Knob 4: Many. How many there are, and how big. At -1 a few heavy comets; at 0 currents of a few files each; at 1 a crowd that fills the panel.
// Buttons: K1 tap throws the whole swarm outward from the middle; it slows, turns and finds its currents again within two seconds.

const W = 64, H = 128;
const GW = 17, GH = 33, NODES = GW * GH;
const MAXN = 440;
const TICK = 16667;
const PACE = 340, PULL = 150, G0 = 1640, EDDY = 32768, CROWD = 260;
const PALS = [
  [0x000000, 0x062a3a, 0x10606e, 0x34acb0, 0xe4fff8],
  [0x000000, 0x0c3820, 0x248a4c, 0x80dc80, 0xfaffe0],
];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025);
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sin = (a) => SIN[(a >> 6) & 1023];
const cos = (a) => SIN[((a >> 6) + 256) & 1023];
const RCP = new Int32Array(1024);
for (let i = 0; i < 1024; i++) RCP[i] = Math.floor(65536 / Math.max(1, i));
const LOG = new Int32Array(200);
for (let i = 1; i < 200; i++) LOG[i] = LOG[i - 1] + Math.floor(114736 / (2 * i - 1));
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const COL = new Int32Array(256);
for (let h = 0; h < 4; h++) for (let l = 0; l < 64; l++) {
  const P = PALS[h & 1], k = Math.min(3, l >> 4), f = l - 16 * k;
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255;
    c |= (a + (((b - a) * f / 16) | 0)) << s;
  }
  COL[h * 64 + l] = l ? c : 0;
}
// outward from the middle of the panel
const OX = new Int32Array(NODES), OY = new Int32Array(NODES);
for (let j = 0, c = 0; j < GH; j++) for (let i = 0; i < GW; i++, c++) {
  const dx = i * 4 - 32, dy = j * 4 - 64, r = root((dx * dx + dy * dy) * 256) || 1;
  OX[c] = ((dx * 4096 / r) | 0), OY[c] = ((dy * 4096 / r) | 0);
}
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
  return { B: new Uint8Array(W * H), VX: new Int32Array(NODES), VY: new Int32Array(NODES), SX: new Int32Array(NODES), SY: new Int32Array(NODES), CX: new Int32Array(NODES), CY: new Int32Array(NODES), BD: new Int32Array(NODES),
    x: new Int32Array(MAXN), y: new Int32Array(MAXN), life: new Int32Array(MAXN), spd: new Int32Array(MAXN), bias: new Int32Array(MAXN), dir: new Int32Array(MAXN), left: new Int32Array(MAXN), T: 0, M: 0,
    STAMP: new Uint8Array(16 * 169), h: 1, n: 0, ph: new Uint32Array(12), rs: 1, acc: 0, fade: 0, tick: 0, k1: 0, k2: 512, k3: 0, k4: 15, burst: 0, rk: -999 };
}
const lay = (s, from) => {
  const { VX, VY, SX, SY, CX, CY, BD, ph, k1, k3 } = s;
  const p = (i) => ph[i] >>> 16;
  const wl = k1 < 0 ? -k1 : 0, reach = k1 > 0 ? 8 + ((k1 * 100) >> 8) : 0, wo = 256 - wl, e = k3 > 0 ? k3 : 0;
  // the stripes the currents run along: how they are tilted, and what three waves and the eddies add to them
  const al = (((sin(p(0)) * 12500 + sin(p(1)) * 5500) >> 14) * wo) >> 8, g0 = G0 - ((G0 * e) >> 9);
  const g1 = g0 + (((2048 - g0) * wl) >> 8), bx = (cos(al) * g1) >> 14, by = (sin(al) * g1) >> 14;
  const K = [[620, 540, p(2), (11000 * wo) >> 8], [-760, 420, p(3), (9000 * wo) >> 8], [260, -900, p(4), (9000 * wo) >> 8]];
  const EA = EDDY * e >> 8, EG = (EA * 6434 >> 10) * 1280 >> 16;
  const cx = 32 * 16 + ((sin(p(5)) * 110) >> 14), cy = 64 * 16 + ((sin(p(6)) * 260) >> 14), spin = p(7);
  for (let j = from; j < GH; j += 4) {
    const y = j * 4;
    for (let i = 0, c = j * GW; i < GW; i++, c++) {
      const x = i * 4;
      let vx = 0, vy = 0, b = 0, sx = 0, sy = 0, kx = 0, ky = 0, eq = 0, egx = 0, egy = 0;
      if (e) {
        const X = x * 1280 + p(9) + ((sin(y * 500 + p(10)) * 8000) >> 14), Y = y * 1100 + p(10) + ((sin(x * 700 + p(3)) * 7000) >> 14);
        const sX = sin(X) >> 6, cX = cos(X) >> 6, sY = sin(Y) >> 6, cY = cos(Y) >> 6; // Q8
        eq = (((sX * sY) >> 8) * EA) >> 8, egx = (((cX * sY) >> 8) * EG) >> 8, egy = (((sX * cY) >> 8) * EG) >> 8;
      }
      const emit = (cq, sq, gx, gy, w, alt) => {
        const ax = gx < 0 ? -gx : gx, ay = gy < 0 ? -gy : gy, m = Math.max(ax, ay) + ((3 * Math.min(ax, ay)) >> 3) + 1;
        const r = RCP[Math.min(1023, (m >> 3) + 1)], nx = clip((gx * r) >> 11, -256, 256), ny = clip((gy * r) >> 11, -256, 256); // Q8
        const sr = -((((sq * cq) >> 13) * PULL) >> 14), cr = (((cq * cq - sq * sq) >> 14) * PULL) >> 14;
        const way = alt ? clip(cq >> 4, -360, 360) : 256;
        const sp = (((PACE * clip(150 + ((m * 15) >> 8), 170, 340)) >> 8) * way) >> 8;
        vx += ((-ny * sp) >> 8) * w, vy += ((nx * sp) >> 8) * w;
        sx += ((nx * sr) >> 8) * w, sy += ((ny * sr) >> 8) * w, kx += ((nx * cr) >> 8) * w, ky += ((ny * cr) >> 8) * w;
        b += (cq * w) >> 8;
      };
      const dx = x * 16 - cx, dy = y * 16 - cy, r = reach ? root(dx * dx + dy * dy) + 1 : 0, wh = reach ? clip((reach * 16 - r) * 2, 0, 256) : 0;
      if (wh < 256) {
        let q = (x - 32) * bx + (y - 64) * by + 192 * wl + eq, gx = bx + egx, gy = by + egy;
        for (let w = 0; w < 3; w++) {
          const [jx, jy, f, a] = K[w], t = x * jx + y * jy + f;
          q += (sin(t) * a) >> 14;
          const g = (((cos(t) * a) >> 14) * 6434) >> 10; // Q? a * 2pi/65536 in Q16: 6.2832
          gx += (g * jx) >> 16, gy += (g * jy) >> 16;
        }
        emit(cos(q), sin(q), gx, gy, 256 - wh, wl > 40);
      }
      if (wh) {
        const ir = RCP[Math.min(1023, r >> 2)];
        const ux = clip((dx * ir) >> 10, -256, 256), uy = clip((dy * ir) >> 10, -256, 256);
        const c2 = (ux * ux - uy * uy) >> 8, s2 = (2 * ux * uy) >> 8;
        const lg = LOG[Math.min(199, r >> 4)] + spin + eq, cu = cos(lg), su = sin(lg);
        const cb = (c2 * cu - s2 * su) >> 8, sb = (s2 * cu + c2 * su) >> 8; // Q14
        const g = Math.min(3500, ir * 9 >> 4);  // about 10430 * 5.83 / r in LEDs
        emit(cb, sb, (((ux * 241 - uy * 87) >> 8) * g) >> 8, (((uy * 241 + ux * 87) >> 8) * g) >> 8, wh, 0);
      }
      vx >>= 8, vy >>= 8, sx >>= 8, sy >>= 8, kx >>= 8, ky >>= 8;
      if (s.burst) {
        const w = Math.min(256, s.burst * 4), v = 200 + s.burst * 6;
        vx += ((((OX[c] * v) >> 8) - vx) * w) >> 8, vy += ((((OY[c] * v) >> 8) - vy) * w) >> 8;
        sx -= (sx * w) >> 8, sy -= (sy * w) >> 8, kx -= (kx * w) >> 8, ky -= (ky * w) >> 8;
      }
      VX[c] = vx, VY[c] = vy, SX[c] = sx, SY[c] = sy, CX[c] = kx, CY[c] = ky, BD[c] = b;
    }
  }
};
const node = (x, y) => clip((y + 512) >> 10, 0, GH - 1) * GW + clip((x + 512) >> 10, 0, GW - 1);
function spawn(s, g, edge) {
  let x = 0, y = 0;
  for (let t = 0; t < 16; t++) {
    if (edge && t < 6) {
      const u = rnd(s, 384), v = u & 127;
      let ok;
      x = u < 128 ? 0 : u < 256 ? W * 256 - 1 : (v & 63) * 256 + 128, y = u < 256 ? v * 256 + 128 : v < 64 ? 0 : H * 256 - 1;
      const c = node(x, y);
      ok = u < 128 ? s.VX[c] : u < 256 ? -s.VX[c] : v < 64 ? s.VY[c] : -s.VY[c];
      if (ok > 60 && Math.abs(s.BD[c]) > 13500) break;
    } else {
      x = rnd(s, W * 256), y = rnd(s, H * 256);
      if (Math.abs(s.BD[node(x, y)]) > 13500) break;
    }
  }
  // the rank sets out side by side, each on its own track
  const T = s.T, M = s.M, c = node(x, y), vx = s.VX[c], vy = s.VY[c], life = 60 + rnd(s, 150), flip = s.k1 < -40 && s.BD[c] < 0 ? -1 : 1;
  s.left[g] = M;
  for (let t = 0, i = g * M; t < M; t++, i++) {
    // alone, a head takes the next track; in a rank, four go abreast and three deep
    const o = s.bias[i] = 2 * ((M > 1 ? t : i) % T) - T + 1, off = o * s.wide * flip * (s.k1 < -40 ? 3 : 5), deep = (t / T | 0) * 6; // LEDs, the first in Q8
    s.x[i] = x + ((vy * off) >> 8) - vx * deep, s.y[i] = y - ((vx * off) >> 8) - vy * deep;
    s.life[i] = life;
    s.spd[i] = 216 + rnd(s, 81);
    const dir = s.dir[i] = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 0 : 2) : vy > 0 ? 1 : 3;
    if (s.k3 < -100) if (dir & 1) s.x[i] = ((s.x[i] >> 11) << 11) + 1024; else s.y[i] = ((s.y[i] >> 11) << 11) + 1024;
  }
}
function stamps(s, R) { // R in 1/16 LED
  const h = s.h = (R + 6 + 15 >> 4) - 1, side = 2 * h + 1, R2 = R * R;
  for (let p = 0; p < 16; p++) for (let j = -h, o = p * side * side; j <= h; j++) for (let i = -h; i <= h; i++, o++) {
    const dx = i * 16 + 8 - (p & 3) * 4 - 2, dy = j * 16 + 8 - (p >> 2) * 4 - 2, d = R2 - dx * dx - dy * dy;
    s.STAMP[o] = d <= 0 ? 0 : Math.min(63, Math.floor((d * 110) / R2));
  }
}
function step(s) {
  const { B, VX, VY, SX, SY, CX, CY, BD, ph, x, y, STAMP } = s;
  const RATE = [330000, 1900000, 4300000, -5100000, 3700000, 1500000, 1130000, 2600000, -9000000, 2100000, -3300000, 0];
  for (let i = 0; i < 12; i++) ph[i] += RATE[i];
  if (s.burst) s.burst--;
  if (s.all) { s.all = 0; for (let k = 0; k < 4; k++) lay(s, k); } else lay(s, s.tick & 3);
  s.tick++;
  // how long a streak lasts, in ticks
  const k2 = s.k2, last = 4 + ((k2 * k2 * 9) >> 18) + ((k2 * 8) >> 10);
  s.fade += Math.floor(16128 / last);
  const d = s.fade >> 8;
  s.fade &= 255;
  if (d) for (let i = 0; i < W * H; i++) { const v = B[i], l = v & 63; if (l) B[i] = l > d ? v - d : 0; }
  const k3 = s.k3, h = s.h, side = 2 * h + 1, sq = side * side, cir = k3 < 0 ? Math.min(256, (-k3 * 5) >> 2) : 0;
  const ex = 32 * 256 + ((sin(ph[5] >>> 16) * 110) >> 10), ey = 64 * 256 + ((sin(ph[6] >>> 16) * 260) >> 10);
  for (let i = 0; i < s.n; i++) {
    if (s.life[i] < 0) continue;
    let px = x[i], py = y[i];
    const gx = clip(px >> 10, 0, GW - 2), gy = clip(py >> 10, 0, GH - 2), fx = (px >> 2) - gx * 256, fy = (py >> 2) - gy * 256, c = gy * GW + gx;
    const w11 = (fx * fy) >> 8, w10 = fx - w11, w01 = fy - w11, w00 = 256 - fx - fy + w11;
    const at = (A) => (A[c] * w00 + A[c + 1] * w10 + A[c + GW] * w01 + A[c + GW + 1] * w11) >> 8;
    const o = s.bias[i] * s.wide * 128, co = cos(o), so = sin(o), q = 256 + (((s.spd[i] - 256) * s.step) >> 9);
    let vx = (at(VX) * q >> 8) + ((at(SX) * co + at(CX) * so) >> 14), vy = (at(VY) * q >> 8) + ((at(SY) * co + at(CY) * so) >> 14);
    if (cir) {
      const ax = vx < 0 ? -vx : vx, ay = vy < 0 ? -vy : vy, sp = Math.max(ax, ay) + ((3 * Math.min(ax, ay)) >> 3);
      let dir = s.dir[i], tx, ty;
      const along = dir & 1 ? py : px, fwd = dir < 2 ? sp : -sp, to = along + fwd;
      if ((along - 1024) >> 11 !== (to - 1024) >> 11) { // a crossing: turn there if the current has turned
        const vf = dir & 1 ? (dir < 2 ? vy : -vy) : dir < 2 ? vx : -vx, va = dir & 1 ? ax : ay;
        if (va * 4 > vf * 5) {
          const line = ((((dir < 2 ? to : along) - 1024) >> 11) << 11) + 1024;
          if (dir & 1) dir = vx > 0 ? 0 : 2, py = line; else dir = vy > 0 ? 1 : 3, px = line;
          s.dir[i] = dir;
        }
      }
      if (dir & 1) tx = ((((px - 1024 + 1024) >> 11) << 11) + 1024 - px) >> 2, ty = dir < 2 ? sp : -sp;
      else ty = ((((py) >> 11) << 11) + 1024 - py) >> 2, tx = dir < 2 ? sp : -sp;
      vx += ((tx - vx) * cir) >> 8, vy += ((ty - vy) * cir) >> 8;
    }
    const m = Math.max(vx < 0 ? -vx : vx, vy < 0 ? -vy : vy), sub = m < 260 ? 1 : m < 520 ? 2 : m < 1040 ? 4 : 8, sh = sub === 1 ? 0 : sub === 2 ? 1 : sub === 4 ? 2 : 3;
    const hue = (cir > 128 ? s.dir[i] === 1 : BD[clip((py + 512) >> 10, 0, GH - 1) * GW + clip((px + 512) >> 10, 0, GW - 1)] < 0) ? 64 : 0;
    for (let k = 1; k <= sub; k++) {
      const qx = px + ((vx * k) >> sh), qy = py + ((vy * k) >> sh), X = qx >> 8, Y = qy >> 8;
      let o = (((qy >> 6) & 3) * 4 + ((qx >> 6) & 3)) * sq;
      for (let j = Y - h; j <= Y + h; j++) {
        if (j < 0 || j >= H) { o += side; continue; }
        for (let a = X - h, t = j * W + a; a <= X + h; a++, t++, o++) {
          const l = STAMP[o];
          if (l && a >= 0 && a < W && l > (B[t] & 63)) B[t] = l | hue;
        }
      }
    }
    px += vx, py += vy;
    x[i] = px, y[i] = py;
    let gone = (px < -512 && vx < 0) || (py < -512 && vy < 0) || (px > W * 256 + 512 && vx > 0) || (py > H * 256 + 512 && vy > 0) ? 1 : 0;
    if (s.k1 > 0 && Math.abs(px - ex) < 700 && Math.abs(py - ey) < 700) gone = 1;
    if (--s.life[i] < 0 || gone) {
      s.life[i] = -1;
      const g = i / s.M | 0;
      if (--s.left[g] <= 0) spawn(s, g, gone);
    }
  }
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const a = kn(kv[0], -256, 256), c = kn(kv[2], -256, 256);
  if (a !== s.k1 || c !== s.k3) s.all = 1;
  s.k1 = a, s.k3 = c;
  s.k2 = kn(kv[1], 0, 1024);
  s.k4 = kn(kv[3], -256, 256);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 12; i++) s.ph[i] = rnd(s, 65536) << 16;
    s.all = 1;
    for (let k = 0; k < 4; k++) lay(s, k);
  }
  const short = s.k2 < 512 ? 512 - s.k2 : 0; // few ticks to a streak: the heads grow, and keep step
  // how many to a rank, how far apart they run, in 512ths of a band, and how many there are
  const k = s.k4, T = k < -170 ? 1 : k < -85 ? 2 : k < 86 ? (s.k1 < -40 ? 3 : 4) : 6, M = s.k2 < 256 && (T === 3 || T === 4) ? 12 : 1;

  s.wide = T === 1 ? 0 : T === 2 ? 60 : T === 3 ? 60 : T === 4 ? 50 + (short >> 6) : 43;
  let want = k < 0 ? 11 + (((256 + k) * (256 + k) * (120-11)) >> 16) : 120 + ((k * (420-120)) >> 8);
  want += (want * (s.k3 > 0 ? s.k3 : 0)) >> 10;
  want -= (want * (s.k1 < 0 ? -s.k1 : 0)) >> 10;
  want = M > 1 ? 24 : want - ((want * short) >> 11);
  if (T !== s.T || M !== s.M) {
    const was = M === s.M ? s.n : 0;
    s.T = T, s.M = M;
    for (let g = 0; g < want; g++) if (g >= was) spawn(s, g, 0); else s.bias[g] = 2 * (g % T) - T + 1;
  } else for (let g = s.n / M | 0; g < want; g++) spawn(s, g, 0);
  s.n = want * M;
  const R = (k < 0 ? 22 + ((k * k * 62) >> 16) : 22 - ((k * 4) >> 8)) + ((short * 6) >> 9);
  s.step = 512 - short;
  if (R !== s.rk) s.rk = R, stamps(s, R);
  if (first) for (let i = 0; i < 240; i++) step(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.burst = 90, s.all = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const B = params.st.B;
  for (let i = 0; i < W * H; i++) {
    const v = B[i];
    if (!(v & 63)) continue;
    const c = COL[v];
    display.setPixel(i & 63, i >> 6, (c >> 16) & 255, (c >> 8) & 255, c & 255);
  }
}
