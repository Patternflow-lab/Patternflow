// ===== Patternflow pattern =====
// Title:   Slipstream
// Family:  sim
// Idea:    Two bands of light, amber and jade, come down the dark side by side and part round something that is never seen. Behind it they swing, fold over each other and roll up, and the light is only in the water that hurries on, so every fold goes from bright to black.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 685; the flow is the vorticity form of the Navier-Stokes equations on 40 by 72 cells with Arakawa's Jacobian and a penalized round body (Angot, Bruneau, Fabrie), and the bands are a sheet of 80 by 134 LEDs carried along backward with Catmull-Rom weights
// Round:   685
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Curl=0..4, Veil=-1..1, Lining=-1..1
//
// Knob 1: Part. How wide the light parts. At -1 the two bands run close together round something small; at 1 they stand well apart round something large.
// Knob 2: Curl. How freely the water turns. At 0 the bands close again behind it and run down smooth; at 2 they swing and roll up; at 4 the rolls are smaller and wind tighter.
// Knob 3: Veil. How much of the water is lit: two threads at -1, two broad veils that nearly fill the panel at 1.
// Knob 4: Lining. Where a band is brightest: along its outer edge at -1, along the parting at 0, and at 1 the light is folded into fine lines.
// Buttons: K1 tap sends the water down at twice the pace. Everything brightens and hurries, and it eases back over the next seconds.

const W = 64, H = 128;
const X = 40, Y = 72, N = X * Y; // the water, in cells of two LEDs
const DW = 80, DH = 134, OX = 8; // the sheet, in LEDs: eight more than the panel on either side, six more below
const UP = 3, DN = DH + UP + 2; // and three rows above it where the water comes in, and two below
const TOP = 16384, MID = 8192; // from one side of the sheet to the other, and the line it parts on
const TICK = 75000; // microseconds, 13 ticks a second, drawn as a straight line from one to the next
const LEVELS = 16;
const SOFT = 700; // of the sheet from one LED to the next
const WARM = [0x000000, 0x2e1e06, 0x7c560e, 0xd2a432, 0xfff0b4];
const COOL = [0x000000, 0x062622, 0x0e5e50, 0x3caa8c, 0x86dcb8];
const RATE = [5800000, 13400000, 3800000, 2600000, 4600000, 3400000]; // the slow clocks, 2^32 to a turn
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
  const three = (make) => [make(), make(), make()], line = () => new Int32Array(X);
  return {
    acc: 0, ph: [0, 0, 0, 0, 0, 0], bx: 0, by: 0, mx: 0, rad: 0, part: 0, nu: 0, drag: 0, dark: 0, rise: 0, surge: 0, run: 0, fast: 0, lining: 999, veil: 999, apart: 999,
    w: new Int16Array(N), was: new Int16Array(N), p: new Int32Array(N), // the spin of the water, how fast it changed a tick ago, and the flow that goes with it
    d: [0, 0].map(() => new Int16Array(DW * DN)), L: [0, 0].map(() => new Uint8Array(DN)), R: [0, 0].map(() => new Uint8Array(DN)), // which part of the sheet has come to each LED, now and next, and from where to where there is any of it
    see: three(() => new Uint32Array(W * H)), l: three(() => new Uint8Array(H)), r: three(() => new Uint8Array(H)), // and what that looks like, a tick ago, now and next, and from where to where there is any light
    LUT: new Uint32Array(LEVELS * 256), T: [line(), line()], U: three(line), V: three(line), CU: [line(), line()], CV: [line(), line()], SU: line(), SV: line(), G: [line(), line()],
  };
}
// what the knobs decide
function turned(s, k1, k2, k3, k4) {
  s.part = 920 + ((k1 * (k1 < 0 ? 620 : 300)) >> 8); // Q8 cells
  s.nu = 196 + Math.floor(552960 / (128 + k2 + ((k2 * k2) >> 7)));
  s.drag = k2 < 512 ? ((512 - k2) * (512 - k2)) >> 6 : 0; // and at the low end the spin dies away
  if (k1 === s.apart && k3 === s.veil && k4 === s.lining) return;
  s.apart = k1, s.lining = k4, s.veil = k3;
  const lit = 204 + ((k3 * (k3 < 0 ? 114 : 52)) >> 8), gap = Math.max(3, 10 + ((lit * 15) >> 8) + ((k1 * (k1 < 0 ? 19 : 31)) >> 8)); // of 256, how much of the sheet is lit and how wide it parts
  const edge = Math.max(2, Math.floor((lit - gap) / 5)); // and how softly it comes up beside the parting
  s.dark = Math.max(0, (256 - lit) * 32 - 256); // nothing of the sheet is seen nearer its sides than this
  k4 = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  // one colour across the sheet, 256 steps, and then the mean of it over ever more of the sheet
  const row = new Uint32Array(257 * 3);
  const one = (u, P, c) => { const l = clip(u, 0, 1023), k = l >> 8, f = l & 255, a = (P[k] >> c) & 255, b = (P[k + 1] >> c) & 255; return a * 256 + (b - a) * f; };
  for (let i = 0; i < 256; i++) {
    const m = Math.abs(2 * i - 255), P = i < 128 ? WARM : COOL; // 1 at the middle, 255 at the rim
    const u = clip(Math.floor(((m - gap - edge) * 1024) / (lit - gap - edge)), 0, 1024); // from the parting to the rim
    let l;
    if (k4 >= 0) { // the light lies along the parting and goes out toward the rim, once or in folds
      const f = (u * (256 + ((k4 * 330) >> 8))) >> 8;
      l = 1023 - (f & 1023);
    } else { // or its brightest line moves out to the rim
      const top = (-k4 * 960) >> 8;
      l = u < top ? Math.floor((u * 1023) / top) : Math.floor(((1024 - u) * 1023) / (1024 - top));
    }
    l = m < gap ? 0 : Math.min(l, Math.floor(((m - gap) * 1023) / edge), (1024 - u) * 6);
    for (let c = 0; c < 3; c++) row[(i + 1) * 3 + c] = row[i * 3 + c] + one(l, P, 16 - 8 * c);
  }
  for (let j = 0; j < LEVELS; j++) for (let i = 0; i < 256; i++) {
    const a = Math.max(0, i - SPREAD[j]), b = Math.min(256, i + SPREAD[j]), n = 256 * 2 * SPREAD[j];
    let v = 0;
    for (let c = 0; c < 3; c++) v = v * 256 + Math.min(255, Math.floor((row[b * 3 + c] - row[a * 3 + c]) / n));
    s.LUT[j * 256 + i] = v;
  }
}
// where the hidden thing is, 256 to an LED of the sheet, and how big: it drifts and breathes over a minute or two
function place(s) {
  const a = (i) => sin(s.ph[i] >>> 16);
  s.mx = 10112 + ((a(0) * 2200 + a(1) * 900) >> 14);
  s.bx = s.mx + ((a(4) * 500) >> 14);
  s.rad = s.part + ((((a(5) * 280) >> 14) * s.part) >> 10); // Q8 cells
  s.by = Math.max(4600 + ((a(2) * 2600) >> 14), 2 * s.rad - 256); // two and a half cells clear of where the water comes in, or it has nowhere to go but the walls
}
function flow(s) {
  const { w, was, p, T } = s;
  for (let i = 0; i < 6; i++) s.ph[i] = (s.ph[i] + RATE[i]) >>> 0;
  const x0 = s.bx, y0 = s.by;
  place(s);
  // how fast it all comes down, cells a tick, Q18. A change of pace is a change everywhere at once.
  const pace = s.fast ? 80000 : 57000 + ((sin(s.ph[3] >>> 16) * 9000) >> 14), more = pace - s.run;
  for (let j = 0, c = 0; j < Y; j++) for (let i = 0; i < X; i++, c++) p[c] -= more * i;
  s.run = pace;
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
  const put = (j) => { for (let i = 1, c = j * X + 1, t = T[j & 1]; i < X - 1; i++, c++) { w[c] = clip(w[c] + ((3 * t[i] - was[c] + 8) >> 4), -32000, 32000); was[c] = t[i]; } };
  for (let j = 1; j < Y - 1; j++) {
    const t = T[j & 1];
    for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) {
      const pn = p[c - X] >> 7, ps = p[c + X] >> 7, pe = p[c + 1] >> 7, pw = p[c - 1] >> 7, a = p[c + X + 1] >> 7, b = p[c - X - 1] >> 7, d = p[c + X - 1] >> 7, e = p[c - X + 1] >> 7;
      const wn = w[c - X], ws = w[c + X], we = w[c + 1], ww = w[c - 1];
      const g = we * (ps + a - pn - e) - ww * (d + ps - b - pn) - ws * (a + pe - d - pw) + wn * (e + pe - b - pw) + w[c + X + 1] * (ps - pe) - w[c - X - 1] * (pw - pn) - w[c + X - 1] * (ps - pw) + w[c - X + 1] * (pe - pn);
      t[i] = clip((((wn + ws + we + ww - 4 * w[c]) * s.nu) >> 13) - (((g >> 9) * 683) >> 12) - ((w[c] * s.drag) >> 13), -32000, 32000);
    }
    if (j > 1) put(j - 1);
  }
  put(Y - 2);
  for (let i = 0; i < X; i++) w[(Y - 1) * X + i] = w[(Y - 2) * X + i];
  // and the flow that goes with that spin, a few steps nearer each tick, every other cell and then the ones between
  for (let k = 0; k < 4; k++) {
    for (let odd = 0; odd < 2; odd++) for (let j = 1; j < Y - 1; j++) for (let i = 1 + ((j + odd) & 1), c = j * X + i; i < X - 1; i += 2, c += 2) p[c] += ((p[c - 1] + p[c + 1] + p[c - X] + p[c + X] - 4 * p[c] + w[c] * 8) * 460 + 512) >> 10;
    for (let i = 1; i < X - 1; i++) p[(Y - 1) * X + i] = p[(Y - 2) * X + i];
  }
}
// one row of cells: how far the water goes in a tick, 4096 to an LED
function row(s, j) {
  const { p } = s, u = s.U[j % 3], v = s.V[j % 3], dn = j < Y - 1 ? X : 0;
  for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) u[i] = (p[c + dn] - p[c - X]) >> 6, v[i] = (p[c - 1] - p[c + 1]) >> 6;
  u[0] = u[X - 1] = 0, v[0] = v[1], v[X - 1] = v[X - 2];
}
// and less half of what it turns on the way
function bent(s, j) {
  const u = s.U[j % 3], v = s.V[j % 3], un = s.U[(j + 2) % 3], us = s.U[(j + 1) % 3], vn = s.V[(j + 2) % 3], vs = s.V[(j + 1) % 3], a = s.CU[j & 1], b = s.CV[j & 1];
  for (let i = 1; i < X - 1; i++) {
    a[i] = clip(u[i] - ((u[i] * (u[i + 1] - u[i - 1]) + v[i] * (us[i] - un[i])) >> 15), -8191, 8191);
    b[i] = clip(v[i] - ((u[i] * (v[i + 1] - v[i - 1]) + v[i] * (vs[i] - vn[i])) >> 15), -4095, 8191);
  }
  a[0] = 0, a[X - 1] = 0, b[0] = b[1], b[X - 1] = b[X - 2];
}
// the sheet a tick on: each LED looks back along the water to where its bit of the sheet has come from
function carry(s) {
  const { CU, CV, SU, SV, bx, by } = s, d = s.d[0], to = s.d[1], L = s.L[0], R = s.R[0], L2 = s.L[1], R2 = s.R[1];
  const rr = s.rad * 2 + 300, r2 = rr * rr;
  row(s, 2), row(s, 3), row(s, 4), bent(s, 3);
  for (let y = 0; y < DH; y++) {
    const at = (y + UP) * DW, j = (y >> 1) + 3, e = y + UP;
    if (y & 1) row(s, j + 2), bent(s, j + 1);
    const from = Math.max(4, (Math.min(L[e - 2], L[e - 1], L[e], L[e + 1]) - 2) & ~1), upto = Math.min(DW - 5, (Math.max(R[e - 2], R[e - 1], R[e], R[e + 1]) + 2) | 1);
    const A = CU[j & 1], B = CV[j & 1], A2 = y & 1 ? CU[(j + 1) & 1] : A, B2 = y & 1 ? CV[(j + 1) & 1] : B;
    for (let i = 0; i < X; i++) SU[i] = A[i] + A2[i], SV[i] = B[i] + B2[i];
    for (let x = 0; x < from; x++) to[at + x] = 0;
    for (let x = from; x <= upto; x++) {
      const i = x >> 1, o = i + (x & 1), u = -((SU[i] + SU[o]) >> 2), v = -((SV[i] + SV[o]) >> 2), fx = (u >> 6) & 63, fy = (v >> 6) & 63;
      const n1 = at + x + (v >> 12) * DW + (u >> 12), n2 = n1 + DW, a = d[n1], b = d[n1 + 1], c = d[n2], f = d[n2 + 1];
      if (Math.abs(b - a) < SOFT && Math.abs(f - c) < SOFT && Math.abs(c - a) < SOFT) { // where the sheet lies wide open, between the four nearest will do
        const h1 = a * 64 + (b - a) * fx, h2 = c * 64 + (f - c) * fx;
        to[at + x] = (h1 * 64 + (h2 - h1) * fy) >> 12;
        continue;
      }
      // where it is drawn thin, a smooth curve through four rows, and through four LEDs of the two nearest
      const n0 = n1 - DW, n3 = n2 + DW, c0 = C0[fx], c1 = C1[fx], c2 = C2[fx], c3 = C3[fx];
      const h0 = (d[n0] * 64 + (d[n0 + 1] - d[n0]) * fx) >> 6, h3 = (d[n3] * 64 + (d[n3 + 1] - d[n3]) * fx) >> 6;
      const h1 = (c0 * d[n1 - 1] + c1 * a + c2 * b + c3 * d[n1 + 2]) >> 12, h2 = (c0 * d[n2 - 1] + c1 * c + c2 * f + c3 * d[n2 + 2]) >> 12;
      to[at + x] = clip((C0[fy] * h0 + C1[fy] * h1 + C2[fy] * h2 + C3[fy] * h3 + 2048) >> 12, Math.min(a, b, c, f), Math.max(a, b, c, f));
    }
    for (let x = upto + 1; x < DW; x++) to[at + x] = TOP;
    // under the hidden thing it is always the parting
    const dy = y * 256 - by, room = r2 - dy * dy;
    if (room > 0) for (let x = (bx - rr) >> 8; x <= (bx + rr) >> 8; x++) if ((x * 256 - bx) * (x * 256 - bx) < room) to[at + x] = MID;
    let first = from, last = upto;
    while (first < upto && to[at + first] === 0) first++;
    while (last > from && to[at + last] === TOP) last--;
    L2[e] = first, R2[e] = last;
    if (y > 0 && y <= H && !s.fast) look(s, y - 1);
  }
  edges(s, 1);
}
// What a row looks like: which colour, 256 across the sheet; how much of the sheet each LED takes in, 16 steps; and how bright, 0 to 250.
function look(s, y) {
  const { G, SU, dark } = s, d = s.d[1], to = s.see[2], at = (y + UP) * DW, j = (y >> 1) + 3, near = Math.min(256, 8 + y * 6); // it comes up out of the dark at the top
  if (!y) glow(s, 3);
  if (y & 1) glow(s, j + 1);
  const A = G[j & 1], B = y & 1 ? G[(j + 1) & 1] : A;
  for (let i = 3; i < X - 3; i++) SU[i] = A[i] + B[i];
  let first = OX, last = OX + W - 1;
  while (first < last && d[at + first] < dark) first++;
  while (last > first && d[at + last] > TOP - dark) last--;
  s.l[2][y] = first = Math.max(OX, first - 1), s.r[2][y] = last = Math.min(OX + W - 1, last + 1);
  for (let x = OX; x < OX + W; x++) to[y * W + x - OX] = x < first ? 0 : 255;
  for (let x = first; x <= last; x++) {
    const c = at + x, m = d[c], h = Math.max(Math.abs(m - d[c - 1]), Math.abs(m - d[c + 1])), v = Math.max(Math.abs(m - d[y ? c - DW : c]), Math.abs(m - d[c + DW]));
    to[y * W + x - OX] = Math.min(255, m >> 6) | (NEAR[Math.min(128, ((h + v) * 9) >> 10)] << 11) | ((((SU[x >> 1] + SU[(x + 1) >> 1]) * near) >> 10) << 18);
  }
}
// The rows above the sheet, where the water comes in with the parting over the middle of the drift, and the last one twice more below.
function edges(s, k) {
  const d = s.d[k], L = s.L[k], R = s.R[k];
  let first = DW, last = 0;
  for (let x = 0; x < DW; x++) {
    const q = clip(Math.floor(((x * 256 - s.mx + 3840) * 32) / 15), 0, TOP);
    d[x] = d[x + DW] = d[x + 2 * DW] = q;
    if (q !== 0 && x < first) first = x;
    if (q !== TOP) last = x;
  }
  for (let y = 0; y < UP; y++) L[y] = first, R[y] = last;
  for (let y = DN - 2; y < DN; y++) { L[y] = L[DN - 3], R[y] = R[DN - 3]; for (let x = 0; x < DW; x++) d[y * DW + x] = d[(DN - 3) * DW + x]; }
}
// How bright a row of cells is. The light is in the water that hurries on: where it hangs back or turns up again, it is dark.
// Past 176 it climbs at half the rate, so the fastest keeps its colour.
function glow(s, j) {
  const { p } = s, g = s.G[j & 1], much = 230 + ((230 * s.surge) >> 8);
  for (let i = 1, c = j * X + 1; i < X - 1; i++, c++) { const q = Math.max(0, (((p[c - 1] - p[c + 1]) >> 6) * much >> 10) - 60); g[i] = Math.min(250, q <= 176 ? q : 88 + (q >> 1)); }
}
function step(s) {
  for (const a of [s.d, s.L, s.R, s.see, s.l, s.r]) a.push(a.shift());
  if (s.rise > 0) s.rise--, s.surge += (288 - s.surge) >> 2;
  else s.surge -= (s.surge + 31) >> 5;
  flow(s), carry(s);
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const K = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  turned(s, ...(first ? [0, 512, 0, 15] : K)); // where the Lab opens the knobs
  if (first) {
    // It has been running for a while, at 1.4 times the pace: in water that much thicker it is the same flow in fewer ticks. A little
    // spin to one side of the hidden thing starts the swinging.
    for (let i = 0; i < 6; i++) s.ph[i] = rnd32();
    for (let j = 22; j < 34; j++) for (let i = 21; i < 27; i++) s.w[j * X + i] = 4000;
    s.fast = 1, s.nu = (s.nu * 359) >> 8;
    place(s);
    for (let i = 0; i < 75; i++) flow(s);
    edges(s, 1);
    for (let y = UP; y < DN; y++) { s.L[1][y] = s.L[1][0], s.R[1][y] = s.R[1][0]; for (let x = 0; x < DW; x++) s.d[1][y * DW + x] = s.d[1][x]; }
    for (let i = 0; i < 165; i++) step(s);
    // and back to its own pace
    for (let i = 0; i < N; i++) s.w[i] = (s.w[i] * 182) >> 8, s.was[i] = (s.was[i] * 130) >> 8, s.p[i] = (s.p[i] * 182) >> 8;
    s.fast = 0, s.run = (s.run * 182) >> 8;
    turned(s, 0, 512, 0, 15);
    for (let i = 0; i < 3; i++) step(s);
    turned(s, ...K);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.rise = 20;
  s.acc += (clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * (256 + s.surge)) >> 8; // hurried, the water runs its clock faster
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const { acc, see, l, r, LUT } = params.st, f = Math.floor((acc * 8) / TICK), e = 8 - f, a = see[0], b = see[1];
  for (let y = 0; y < H; y++) {
    const to = Math.max(r[0][y], r[1][y]) - OX;
    for (let x = Math.min(l[0][y], l[1][y]) - OX, i = y * W + x; x <= to; x++, i++) {
      const m = a[i] * e + b[i] * f, c = LUT[((m >> 6) & 0xf00) | ((m >> 3) & 255)], k = m >> 22; // all three at once, between a tick ago and now
      if (c && k) {
        const rb = (c & 0xff00ff) * k;
        display.setPixel(x, y, Math.min(255, Math.floor(rb / 8388608)), Math.min(255, (((c >> 8) & 255) * k) >> 7), Math.min(255, (rb & 65535) >> 7));
      }
    }
  }
}
