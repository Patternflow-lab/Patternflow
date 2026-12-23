// ===== Patternflow pattern =====
// Title:   Slipstream
// Family:  sim
// Idea:    Two bands of light, amber and jade, come down the dark side by side and part round something that is never seen. Behind it they swing, fold over each other and roll up, and the light is only in the water that hurries on, so every fold goes from bright to black.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 685; the flow is the vorticity form of the Navier-Stokes equations on 36 by 72 cells with Arakawa's Jacobian and a penalized round body (Angot, Bruneau, Fabrie), and the bands are a sheet of 72 by 134 LEDs carried along backward with Catmull-Rom weights
// Round:   685
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Curl=0..4, Veil=-1..1, Lining=-1..1
//
// Knob 1: Part. x
// Knob 2: Curl. x
// Knob 3: Veil. x
// Knob 4: Lining. x
// Buttons: K1 tap knocks the hidden thing across the stream; it swings back over a few seconds, and the fold it throws rolls down the panel.

const W = 64, H = 128;
const X = 40, Y = 72, N = X * Y; // the water, in cells of two LEDs
const DW = 80, DH = 134, OX = 8; // the sheet, in LEDs: eight more than the panel on either side, six more below
const TOP = 16384, MID = 8192; // from one side of the sheet to the other, and the line it parts on
const TICK = 33333; // microseconds, 30 ticks a second
const LEVELS = 16;
const WARM = [0x000000, 0x2e1e06, 0x7c560e, 0xd2a432, 0xfff0b4];
const COOL = [0x000000, 0x062622, 0x0e5e50, 0x3caa8c, 0xcdf0d7];

const RATE = [2900000, 6700000, 1900000, 1300000, 2300000, 1700000];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
// the sine of an angle in 65536ths of a turn, Q14, Bhaskara's
function sin(a) {
  const h = a & 32767, v = (h >> 6) * (512 - (h >> 6)), q = Math.floor((v * 16384) / (81920 - (v >> 2)));
  return a & 32768 ? -q : q;
}
// the four weights of a smooth curve through four neighbours, by how far past the second one, in 64ths, Q12
const C0 = new Int32Array(64), C1 = new Int32Array(64), C2 = new Int32Array(64), C3 = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  C0[i] = (128 * i * i - i * i * i - 4096 * i) >> 7;
  C2[i] = (4096 * i + 256 * i * i - 3 * i * i * i) >> 7;
  C3[i] = (i * i * i - 64 * i * i) >> 7;
  C1[i] = 4096 - C0[i] - C2[i] - C3[i];
}
const SPREAD = [1, 2, 3, 4, 6, 8, 10, 13, 17, 22, 29, 38, 50, 66, 90, 128]; // half of how much of the sheet one LED takes in, 256ths
const NEAR = new Uint8Array(129);
for (let i = 0, l = 0; i <= 128; i++) { while (l < LEVELS - 1 && SPREAD[l] < i) l++; NEAR[i] = l; }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function newState() {
  return { acc: 0, w: new Int16Array(N), r: new Int16Array(N), p: new Int32Array(N), d: new Int16Array(DW * DH), L: new Uint8Array(DH), R: new Uint8Array(DH), LUT: new Uint32Array(LEVELS * 256), G: [new Int32Array(X), new Int32Array(X)], ph: [0, 0, 0, 0, 0, 0], bx: 0, by: 0, mx: 0, rad: 0, nu: 0, wide: 36 * 256, drag: 0, fast: 0, rise: 0, surge: 0, run: 0, lining: 999, veil: 999, pace: 0, T: [new Int32Array(X), new Int32Array(X)], E: [0, 0, 0, 0].map(() => new Int32Array(DW)), U: [0, 0, 0].map(() => new Int32Array(X)), V: [0, 0, 0].map(() => new Int32Array(X)), CU: [new Int32Array(X), new Int32Array(X)], CV: [new Int32Array(X), new Int32Array(X)] };
}
// what the knobs decide
function turned(s, k1, k2, k3, k4) {
  s.part = 920 + ((k1 * (k1 < 0 ? 620 : 760)) >> 8); // Q8 cells
  s.nu = 98 + Math.floor(276480 / (128 + k2 + ((k2 * k2) >> 7)));
  s.drag = k2 < 512 ? ((512 - k2) * (512 - k2)) >> 7 : 0; // and at the low end the spin dies away
  if (k3 === s.veil && k4 === s.lining) return;
  s.lining = k4, s.veil = k3;
  const lit = k3 < 0 ? 170 + ((k3 * 96) >> 8) : 170 + ((k3 * 86) >> 8), gap = 8 + ((lit * 15) >> 8); // of 256, how much of the sheet is lit and how wide it parts
  k4 = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  // one colour across the sheet, 256 steps, and then the mean of it over ever more of the sheet
  const row = new Uint32Array(257 * 3);
  const one = (u, P, c) => { const l = clip(u, 0, 1023), k = l >> 8, f = l & 255, a = (P[k] >> c) & 255, b = (P[k + 1] >> c) & 255; return a * 256 + (b - a) * f; };
  for (let i = 0; i < 256; i++) {
    const m = Math.abs(2 * i - 255), P = i < 128 ? WARM : COOL; // 1 at the middle, 255 at the rim
    const u = clip(Math.floor(((m - gap) * 1024) / (lit - gap)), 0, 1024); // from the parting to the rim
    let l;
    if (k4 >= 0) { // the light lies along the parting and goes out toward the rim, once or in folds
      const f = (u * (256 + ((k4 * 330) >> 8))) >> 8;
      l = 1023 - (f & 1023);
    } else { // or its brightest line moves out to the rim
      const top = (-k4 * 960) >> 8;
      l = u < top ? Math.floor((u * 1023) / top) : Math.floor(((1024 - u) * 1023) / (1024 - top));
    }
    l = m < gap ? 0 : Math.min(l, (m - gap) * 90, (1024 - u) * 6);
    for (let c = 0; c < 3; c++) row[(i + 1) * 3 + c] = row[i * 3 + c] + one(l, P, 16 - 8 * c);
  }
  for (let j = 0; j < LEVELS; j++) for (let i = 0; i < 256; i++) {
    const a = Math.max(0, i - SPREAD[j]), b = Math.min(256, i + SPREAD[j]), n = 256 * 2 * SPREAD[j];
    let v = 0;
    for (let c = 0; c < 3; c++) v = v * 256 + Math.min(255, Math.floor((row[b * 3 + c] - row[a * 3 + c]) / n));
    s.LUT[j * 256 + i] = v;
  }
}
// where the hidden thing is, 256 to an LED of the sheet: it drifts, and a knock sets it swinging
function place(s) {
  const a = (i) => sin(s.ph[i] >>> 16);
  s.mx = 10112 + ((a(0) * 2200 + a(1) * 900) >> 14);
  s.bx = s.mx + ((a(4) * 500) >> 14);
  s.by = 7680 + ((a(2) * 2200) >> 14);
  s.rad = s.part + ((((a(5) * 280) >> 14) * s.part) >> 10); // Q8 cells
}
function flow(s) {
  const { w, r, p, T } = s;
  for (let i = 0; i < 6; i++) s.ph[i] = (s.ph[i] + RATE[i]) >>> 0;
  const x0 = s.bx, y0 = s.by;
  place(s);
  if (s.rise > 0) s.rise--, s.surge += (288 - s.surge) >> 2;
  else s.surge -= (s.surge + 47) >> 6;
  // how fast it all comes down, cells a tick, Q18. A change of pace is a change everywhere at once.
  const calm = 28500 + ((sin(s.ph[3] >>> 16) * 4500) >> 14), U = s.fast ? 57000 : calm + ((calm * s.surge) >> 8), more = U - s.run;
  if (more) for (let j = 0, c = 0; j < Y; j++) for (let i = 0; i < X; i++, c++) p[c] -= more * i;
  s.run = U;
  // The hidden thing: the water in it goes where it goes. What that takes from the flow turns up as spin along its rim.
  const R = s.rad, bx = s.bx >> 1, by = (s.by >> 1) + 768, us = (s.bx - x0) << 9, vs = (s.by - y0) << 9;
  const inv = Math.floor(2097152 / R), i0 = (bx - R) >> 8, i1 = ((bx + R) >> 8) + 1, j0 = (by - R) >> 8, j1 = ((by + R) >> 8) + 1;
  const held = (dx, dy) => clip(((((R * R - dx * dx - dy * dy) >> 8) * inv) >> 14) + 128, 0, 256);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = j * X + i, dx = i * 256 - bx, dy = j * 256 - by;
    let q = held(dx + 128, dy);
    if (q) { const e = (((p[c] - p[c + 1] - vs) >> 3) * q) >> 8; w[c] = clip(w[c] - e, -32000, 32000); w[c + 1] = clip(w[c + 1] + e, -32000, 32000); }
    q = held(dx, dy + 128);
    if (q) { const e = (((p[c + X] - p[c] - us) >> 3) * q) >> 8; w[c] = clip(w[c] + e, -32000, 32000); w[c + X] = clip(w[c + X] - e, -32000, 32000); }
  }
  // The water carries its own spin along (Arakawa's sum, which neither makes nor loses any) and the spin spreads.
  const put = (j) => { for (let i = 1, c = j * X + 1, t = T[j & 1]; i < X - 1; i++, c++) { w[c] = clip(w[c] + ((3 * t[i] - r[c] + 8) >> 4), -32000, 32000); r[c] = t[i]; } };
  for (let j = 1; j < Y - 1; j++) {
    const t = T[j & 1];
    for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) {
      const pn = p[c - X] >> 6, ps = p[c + X] >> 6, pe = p[c + 1] >> 6, pw = p[c - 1] >> 6, a = p[c + X + 1] >> 6, b = p[c - X - 1] >> 6, d = p[c + X - 1] >> 6, e = p[c - X + 1] >> 6;
      const wn = w[c - X], ws = w[c + X], we = w[c + 1], ww = w[c - 1];
      const g = we * (ps + a - pn - e) - ww * (d + ps - b - pn) - ws * (a + pe - d - pw) + wn * (e + pe - b - pw) + w[c + X + 1] * (ps - pe) - w[c - X - 1] * (pw - pn) - w[c + X - 1] * (ps - pw) + w[c - X + 1] * (pe - pn);
      t[i] = clip((((wn + ws + we + ww - 4 * w[c]) * s.nu) >> 13) - (((g >> 10) * 683) >> 12) - ((w[c] * s.drag) >> 13), -32000, 32000);
    }
    if (j > 1) put(j - 1);
  }
  put(Y - 2);
  for (let i = 0; i < X; i++) w[(Y - 1) * X + i] = w[(Y - 2) * X + i];
  // and the flow that goes with that spin, a few steps nearer each tick
  for (let k = 0; k < 4; k++) {
    for (let j = 1; j < Y - 1; j++) for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) p[c] += ((p[c - 1] + p[c + 1] + p[c - X] + p[c + X] - 4 * p[c] + w[c] * 8) * 460 + 512) >> 10;
    for (let i = 1; i < X - 1; i++) p[(Y - 1) * X + i] = p[(Y - 2) * X + i];
  }
}
// one row of cells: how far the water goes in a tick, 4096 to an LED
function row(s, j) {
  const { p } = s, u = s.U[j % 3], v = s.V[j % 3];
  for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) u[i] = (p[c + X] - p[c - X]) >> 6, v[i] = (p[c - 1] - p[c + 1]) >> 6;
  u[0] = u[X - 1] = 0, v[0] = v[1], v[X - 1] = v[X - 2];
}
// and less half of what it turns on the way
function bent(s, j) {
  const u = s.U[j % 3], v = s.V[j % 3], un = s.U[(j + 2) % 3], us = s.U[(j + 1) % 3], vn = s.V[(j + 2) % 3], vs = s.V[(j + 1) % 3], a = s.CU[j & 1], b = s.CV[j & 1];
  for (let i = 1; i < X - 1; i++) {
    a[i] = clip(u[i] - ((u[i] * (u[i + 1] - u[i - 1]) + v[i] * (us[i] - un[i])) >> 15), -4095, 4095);
    b[i] = clip(v[i] - ((u[i] * (v[i + 1] - v[i - 1]) + v[i] * (vs[i] - vn[i])) >> 15), -4095, 4095);
  }
  a[0] = 0, a[X - 1] = 0, b[0] = b[1], b[X - 1] = b[X - 2];
}
const inlet = (s, x) => clip(Math.floor(((x * 256 - s.mx + (s.wide >> 1)) * 64) / (s.wide >> 8)), 0, TOP);
function carry(s) {
  const { d, L, R, E, CU, CV } = s;
  const cx = s.bx, cy = s.by, rr = s.rad * 2 + 300, r2 = rr * rr;
  // the rows as they were: two above, this one, and the two below still stand in the sheet
  for (let x = 0; x < DW; x++) E[2][x] = E[3][x] = inlet(s, x);
  let L1 = 2, R1 = DW - 3; // the lit part of the row above, as it was
  row(s, 2), row(s, 3), row(s, 4), bent(s, 3);
  for (let y = 0; y < DH; y++) {
    const at = y * DW, j = (y >> 1) + 3;
    if (y & 1) row(s, j + 2), bent(s, j + 1); 
    const me = E[y & 3]; // holds row y as it was
    for (let x = 0; x < DW; x++) me[x] = d[at + x];
    const l0 = L[y], r0 = R[y], y1 = Math.min(y + 1, DH - 1), y2 = Math.min(y + 2, DH - 1);
    const from = Math.max(2, Math.min(L1, l0, L[y1]) - 1), upto = Math.min(DW - 3, Math.max(R1, r0, R[y1]) + 1);
    L1 = l0, R1 = r0;
    let first = DW, last = 0;
    const A = CU[j & 1], B = CV[j & 1], A2 = y & 1 ? CU[(j + 1) & 1] : A, B2 = y & 1 ? CV[(j + 1) & 1] : B;
    const dy = y * 256 - cy, dy2 = dy * dy;
    const get = (k, x) => (k < 0 ? E[(y + k) & 3][x] : k === 0 ? me[x] : k === 1 ? d[y1 * DW + x] : d[y2 * DW + x]);
    for (let x = from; x <= upto; x++) {
      const i = x >> 1, o = x & 1, u = (A[i] + A[i + o] + A2[i] + A2[i + o]) >> 2, v = (B[i] + B[i + o] + B2[i] + B2[i + o]) >> 2;
      const px = x * 4096 - u, py = 4096 - v, a = px >> 12, b = (py >> 12) - 1, fx = (px >> 6) & 63, fy = (py >> 6) & 63;
      const n0 = get(b, a), n1 = get(b, a + 1), n2 = get(b + 1, a), n3 = get(b + 1, a + 1);
      const lo = Math.min(n0, n1, n2, n3), hi = Math.max(n0, n1, n2, n3);
      let q = lo;
      if (hi > lo) {
        const c0 = C0[fx], c1 = C1[fx], c2 = C2[fx], c3 = C3[fx];
        const h0 = (c0 * get(b - 1, a - 1) + c1 * get(b - 1, a) + c2 * get(b - 1, a + 1) + c3 * get(b - 1, a + 2)) >> 12;
        const h1 = (c0 * get(b, a - 1) + c1 * n0 + c2 * n1 + c3 * get(b, a + 2)) >> 12;
        const h2 = (c0 * get(b + 1, a - 1) + c1 * n2 + c2 * n3 + c3 * get(b + 1, a + 2)) >> 12;
        const h3 = (c0 * get(b + 2, a - 1) + c1 * get(b + 2, a) + c2 * get(b + 2, a + 1) + c3 * get(b + 2, a + 2)) >> 12;
        q = clip((C0[fy] * h0 + C1[fy] * h1 + C2[fy] * h2 + C3[fy] * h3 + 2048) >> 12, lo, hi);
      }
      const dx = x * 256 - cx;
      if (dx * dx + dy2 < r2) q = MID;
      d[at + x] = q;
      if (q !== 0 && x < first) first = x;
      if (q !== TOP) last = x;
    }
    for (let x = 0; x < from; x++) if (d[at+x] !== 0) d[at + x] = 0;
    L[y] = first, R[y] = last;
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const K = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  turned(s, ...(first ? [0, 512, 0, 15] : K));
  if (first) {
    // It has been running for half a minute with the knobs where they open, at twice the pace: in water twice as thick that is the
    // same flow in half the ticks. A little spin to one side of the hidden thing starts the swinging.
    for (let i = 0; i < 6; i++) s.ph[i] = rnd32();
    s.fast = 1, s.nu *= 2;
    for (let j = 22; j < 34; j++) for (let i = 21; i < 27; i++) s.w[j * X + i] = 4000;
    place(s);
    for (let y = 0; y < DH; y++) { for (let x = 0; x < DW; x++) s.d[y * DW + x] = inlet(s, x); s.L[y] = 2; s.R[y] = DW - 3; }
    for (let i = 0; i < 520; i++) { flow(s); if (i >= 180) carry(s); }
    for (let i = 0; i < N; i++) s.w[i] >>= 1, s.r[i] >>= 2, s.p[i] >>= 1;
    s.fast = 0, s.run >>= 1;
    s.lining = 999;
    turned(s, ...K);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.rise = 14;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, flow(s), carry(s);
}
export function draw(display, params) {
  const s = params.st, { d, L, R, LUT, p } = s, G = s.G;
  for (let y = 0; y < H; y++) {
    const at = y * DW, up = y ? at - DW : at, dn = at + DW;
    // the light is in the water that hurries on: where it hangs back or turns up again, it is dark
    const j = (y >> 1) + 3;
    if (!(y & 1)) glow(s, j), glow(s, j + 1);
    const A = G[j & 1], B = y & 1 ? G[(j + 1) & 1] : A;
    for (let x = Math.max(OX, Math.min(L[y], L[y ? y - 1 : 0], L[y + 1])), e = Math.min(OX + W - 1, Math.max(R[y], R[y ? y - 1 : 0], R[y + 1])); x <= e; x++) {
      const q = d[at + x], l = Math.abs(q - d[at + x - 1]), r = Math.abs(q - d[at + x + 1]), u = Math.abs(q - d[up + x]), b = Math.abs(q - d[dn + x]);
      const g = Math.min(128, (((l > r ? l : r) + (u > b ? u : b)) * 9) >> 10), c = LUT[(NEAR[g] << 8) + Math.min(255, q >> 6)];
      if (!c) continue;
      const i = x >> 1, o = x & 1, m = (A[i] + A[i + o] + B[i] + B[i + o]) >> 2;
      if (m) display.setPixel(x - OX, y, Math.min(255, ((c >> 16) * m) >> 8), Math.min(255, (((c >> 8) & 255) * m) >> 8), Math.min(255, ((c & 255) * m) >> 8));
    }
  }
}
function glow(s, j) {
  const { p } = s, g = s.G[j & 1];
  for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) g[i] = clip((((p[c - 1] - p[c + 1]) >> 6) * 460 >> 10) - 60, 0, 340);
  g[0] = g[1], g[X - 1] = g[X - 2];
}
