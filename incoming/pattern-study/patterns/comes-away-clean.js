// ===== Patternflow pattern =====
// Title:   Comes Away Clean
// Family:  soapcut
// Idea:    A wall of coloured soap is scored into squares but never cut through, so it stands whole until a blade slides down behind its face, and then the picture on it comes away as loose dice, tumbling past the next picture, which is already being scored.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: soap scored in a grid and shaved off as cubes, the way soap-cutting videos do it, pattern round 666
// Round:   666
// ===============================
// @matrix 64x128
// @knobs Score=-1..1, Dice=0..4, Blade=-1..1, Cling=-1..1
//
// Knob 1: Score. How the face is scored: at -1 into tall sticks, at 0 into cubes, at 1 into wide planks.
// Knob 2: Dice. How small the pieces are, from four across the wall to ten.
// Knob 3: Blade. Which end of the blade leads: at -1 the left one is far ahead and the face goes in a slope from that side, at 1 the right one.
// Knob 4: Cling. How the pieces hold together: at -1 every die pops off alone, at 1 slabs of four by four cells come away and stay whole.
//
const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const iabs = (v) => (v < 0 ? -v : v), clip = (v, a, b) => (v < a ? a : v > b ? b : v), tdiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => { let r = s.rs; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; s.rs = r; return (r >>> 16) % m; };
function isqrt(n) { let r = 0, b = 1 << 30; while (b > n) b >>= 2; while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; } return r; }
const SIN = new Int16Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) { const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q); SIN[a] = a < 512 ? v : -v; }
const sn = (a) => SIN[a & 1023], cs = (a) => SIN[(a + 256) & 1023];
const mix = (a, b, k) => { const z = 256 - k; return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00); };
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00); // k to 256
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
// smooth noise, 256 to a cell, 0 to 255
const ease = (t) => (t * t * (768 - 2 * t)) >> 16;
function noise(x, y, k) {
  const ix = x >> 8, iy = y >> 8, fx = ease(x & 255), fy = ease(y & 255);
  const a = (hash(ix + k, iy) & 255) * (256 - fx) + (hash(ix + 1 + k, iy) & 255) * fx, b = (hash(ix + k, iy + 1) & 255) * (256 - fx) + (hash(ix + 1 + k, iy + 1) & 255) * fx;
  return (a * (256 - fy) + b * fy) >> 16;
}
const PALS = [ // four soaps to a loaf
  [0xff2d78, 0xffd9c8, 0x00a8a0, 0x0c4a8c], [0x1430c8, 0x00b4ff, 0xe6fbff, 0xff5a96], [0xffb400, 0xff4614, 0xfff0c8, 0xc8145a],
  [0x7828dc, 0xffa0dc, 0xfff0e6, 0x28c8c8], [0x00a050, 0xd2f03c, 0xffffe0, 0x007896], [0xe61e28, 0xffe6dc, 0xff8ca0, 0x780a64],
  [0x2818a0, 0x7a64ff, 0xff78c8, 0xffe08c], [0x00c8aa, 0xf0fff0, 0xff8c50, 0xe61e64],
];
const CELL = [4096, 3392, 2752, 2176, 1600]; // how wide a die is, 256ths of a LED
const NL = 6, MC = 26, MR = 46, NP = 160; // layers kept, most columns and rows of one, most pieces in the air
const GAP = 104 * 256; // from one blade to the next
const ST = sn(76), CT = cs(76); // the eye looks down on the wall by 27 degrees
const FLAT = 214;

const newLayer = () => ({
  pic: new Uint8Array(N), ramp: new Uint32Array(256), made: 0, kind: 0, seed: 0, u: 0, v: 0, w: 0, on: 0, disc: new Int32Array(28),
  ph: 0, pv: 0, nc: 0, nr: 0, XB: new Int16Array(MC + 1), YB: new Int16Array(MR + 1), CI: new Uint8Array(W), RI: new Uint8Array(H), CX: new Uint8Array(W), CY: new Uint8Array(H),
  gone: new Uint8Array(MC), e: 0, sl: 0,
});
const newState = () => {
  const L = [], P = [];
  for (let i = 0; i < NL; i++) L.push(newLayer());
  for (let i = 0; i < NP; i++) P.push({ on: 0, l: 0, cn: 1, rn: 1, u0: 0, v0: 0, u1: 0, v1: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, A: new Int32Array(9), ax: 0, ay: 0, az: 0, th: 0, w: 0, fuse: 0, hit: 0 });
  return { init: 0, rs: 1, acc: 0, t: 0, L, P, first: 0, pal: -1, pal2: -1, kind: -1, k1: 0, k2: 512, k3: 0, k4: 15, cw: 0, ch: 0, d: 0, tall: 0 };
};
// ---- a layer ----------------------------------------------------------------------------------------------------------------
const pale = (c) => (c >> 16) + ((c >> 8) & 255) + (c & 255) > 600;
function design(s, L) {
  let p; do p = rnd(s, 8); while (p === s.pal || p === s.pal2);
  s.pal2 = s.pal; s.pal = p;
  const C = PALS[p], o = rnd(s, 4), way = rnd(s, 2) ? 1 : 3;
  for (let i = 0; i < 256; i++) { const q = i * 3, a = o + way * (q >> 8); L.ramp[i] = mix(C[a & 3], C[(a + way) & 3], clip(((q & 255) - 88) * 3, 0, 256)); }
  do p = rnd(s, 7); while (p === s.kind);
  s.kind = L.kind = p; L.seed = rnd(s, 4096) * 8; L.w = rnd(s, 4); L.u = 8 + rnd(s, 48); L.v = 16 + rnd(s, 96);
  for (let i = 0; i < 7; i++) { L.disc[i * 4] = rnd(s, 64); L.disc[i * 4 + 1] = rnd(s, 128); L.disc[i * 4 + 2] = 8 + rnd(s, 14); L.disc[i * 4 + 3] = 1 + rnd(s, 3); }
  L.on = 0; while (pale(C[(o + way * L.on) & 3])) L.on++; // discs lie on a soap that is not the pale one, or pale dice fall on a pale wall
  L.ph = rnd(s, 256); L.pv = rnd(s, 256); L.made = 0;
}
const root = (dx, dy) => isqrt((dx * dx + dy * dy) * 256); // 16ths of a LED
function angle(x, y) { // 1024 to the turn
  const a = iabs(x), b = iabs(y); if (!a && !b) return 0;
  const q = a > b ? tdiv(b * 256, a) : tdiv(a * 256, b), t = (q * (201 - ((q * 73) >> 8))) >> 8; // 128 to an eighth of it
  let g = a > b ? t : 256 - t; if (x < 0) g = 512 - g;
  return y < 0 ? -g : g;
}
function paint(L, rows) { // some more rows of its picture
  for (; rows > 0 && L.made < H; rows--, L.made++) for (let y = L.made, x = 0; x < W; x++) {
    let v = 0;
    if (L.kind === 4) { v = L.on * 85; for (let i = 0; i < 28; i += 4) { const q = root(x - L.disc[i], y - L.disc[i + 1]) - L.disc[i + 2] * 16; if (q < 0) v = ((L.on + (q < -80 && q > -128 ? 0 : L.disc[i + 3])) & 3) * 85; } }
    else {
      const n = noise(x * 9, y * 9, L.seed);
      if (L.kind === 0) v = n * 3 + x * L.w + y * 2;
      else if (L.kind === 1) v = clip(y * 2 + n - 128, 0, 255);
      else if (L.kind === 2) v = (root(x - L.u, y - L.v) >> 1) + n;
      else if (L.kind === 3) v = ((L.w & 1 ? x : 64 - x) + y) * 7 + (n >> 1);
      else if (L.kind === 5) v = (root(x - L.u, y - L.v) * (190 + ((sn(angle(x - L.u, y - L.v) * (L.w + 4)) * 60) >> 14))) >> 8;
      else v = (iabs(((x + L.u) & (L.w & 1 ? 31 : 63)) - (L.w & 1 ? 16 : 32)) + (L.w & 2 ? y : 127 - y)) * 6 + (n >> 2);
      v &= 511; if (v > 255) v = 511 - v;
    }
    L.pic[y * W + x] = v;
  }
}
// where it is scored, on whole LEDs: the first LED of a cell is the groove
function grid(s, L) {
  let c = 0, a = 32 * 256 - ((L.ph * s.cw) >> 8); while (a > 0) a -= s.cw;
  for (; c <= MC; c++, a += s.cw) { L.XB[c] = a >> 8; if (a >= W * 256) break; }
  L.nc = c; c = 0; a = 64 * 256 - ((L.pv * s.ch) >> 8); while (a > 0) a -= s.ch;
  for (; c <= MR; c++, a += s.ch) { L.YB[c] = a >> 8; if (a >= H * 256) break; }
  L.nr = c;
  const cls = (at, from, to) => (at === from ? 0 : at === from + 1 && to - from > 3 ? 1 : at === to - 1 && to - from > 5 ? 3 : 2);
  for (let i = 0; i < L.nc; i++) for (let x = Math.max(0, L.XB[i]); x < Math.min(W, L.XB[i + 1]); x++) { L.CI[x] = i; L.CX[x] = cls(x, L.XB[i], L.XB[i + 1]); }
  for (let i = 0; i < L.nr; i++) for (let y = Math.max(0, L.YB[i]); y < Math.min(H, L.YB[i + 1]); y++) { L.RI[y] = i; L.CY[y] = cls(y, L.YB[i], L.YB[i + 1]); }
}
const edge = (L, x) => L.e + ((x - 32) * L.sl); // how far down the blade behind it is at x
// which cells hold on to each other round this one: four by four, four by two, two by two, two by one, or none
const CL = new Int32Array(4);
function hold(L, c, r, w, h) { // a block of them, if nothing of it has gone yet
  CL[0] = c & ~(w - 1); CL[1] = r & ~(h - 1); CL[2] = Math.min(w, L.nc - CL[0]); CL[3] = Math.min(h, L.nr - CL[1]);
  for (let i = CL[0]; i < CL[0] + CL[2]; i++) if (L.gone[i] > CL[1]) return 0;
  return 1;
}
function clump(s, L, c, r) {
  const two = s.ch < 3000 ? 2 : 1, h = hash((c >> 2) + L.seed, r >> (two - 1)), k = s.k4 + 256; // tall ones hold only sideways
  if (k > 330 && (hash((c >> 2) + L.seed, (r >> two) + 99) & 511) < (k - 330) * 3 && hold(L, c, r, 4, two * 2)) return;
  if ((h & 511) < k - 230 && hold(L, c, r, 4, two)) return;
  if (((h >>> (9 + (c & 2))) & 511) < k - 60 && hold(L, c, r, 2, two)) return;
  if (((h >>> (14 + (c & 2) + (r & 1))) & 511) < k + 40 && k > 40 && hold(L, c, r, 2, 1)) return;
  hold(L, c, r, 1, 1);
}
// is the clump in CL the top one of all its columns
const loose = (L) => { for (let c = CL[0]; c < CL[0] + CL[2]; c++) if (L.gone[c] !== CL[1]) return 0; return 1; };
const A0 = new Int32Array([16384, 0, 0, 0, 16384, 0, 0, 0, 16384]), RT = new Int32Array(9);
// a turned about an axis, into RT: the rows of a are the box's three axes in space, x to the right, y down the wall and z out of it
function turn(a, ax, ay, az, th) {
  const c = cs(th), n = sn(th), ic = 16384 - c;
  for (let i = 0; i < 9; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2], q = (((ax * x + ay * y) >> 14) + ((az * z) >> 14)) * ic >> 14;
    RT[i] = ((x * c) >> 14) + ((q * ax) >> 14) + (((ay * z - az * y) >> 14) * n >> 14);
    RT[i + 1] = ((y * c) >> 14) + ((q * ay) >> 14) + (((az * x - ax * z) >> 14) * n >> 14);
    RT[i + 2] = ((z * c) >> 14) + ((q * az) >> 14) + (((ax * y - ay * x) >> 14) * n >> 14);
  }
}
const lean = (p) => -((p * p * 56) >> 16); // the blade pushes the top of it out
const foot = (s, h, th) => -(s.d >> 1) - ((h * 128 * sn(th)) >> 14); // how far out its middle is: it turns about its foot
// how far the blade is behind the clump in CL, 0 to 256
const past = (L) => { const v0 = L.YB[CL[1]], v1 = L.YB[CL[1] + CL[3]]; return clip(tdiv(edge(L, (L.XB[CL[0]] + L.XB[CL[0] + CL[2]]) >> 1) - v0 * 256, v1 - v0), 0, 256); };
function release(s, l, L) { // the clump in CL comes loose
  let f = null; for (let i = 0; i < NP; i++) if (!s.P[i].on) { f = s.P[i]; break; }
  if (!f) return;
  f.on = 1; f.l = l; f.cn = CL[2]; f.rn = CL[3]; f.hit = 0;
  f.u0 = L.XB[CL[0]] + 1; f.u1 = L.XB[CL[0] + CL[2]]; f.v0 = L.YB[CL[1]] + 1; f.v1 = L.YB[CL[1] + CL[3]];
  f.x = (f.u0 + f.u1) * 128; f.y = (f.v0 + f.v1) * 128; f.z = foot(s, f.v1 - f.v0, lean(256));
  const wild = clip(-s.k4, 0, 256); // with nothing to hold on to they jump
  f.vx = ((rnd(s, 81) - 40) * (128 + wild)) >> 7; f.vx += L.sl >> 3; f.vy = 10 + rnd(s, 30) - ((rnd(s, 420) * wild) >> 8); f.vz = 40 + rnd(s, 90);
  turn(A0, 16384, 0, 0, lean(256)); for (let i = 0; i < 9; i++) f.A[i] = RT[i];
  spin(s, f, 5 + rnd(s, 9)); f.w = -f.w; f.fuse = 14 + rnd(s, 26) + ((s.k4 + 256) >> 3);
}
function spin(s, f, w) { const b = rnd(s, 220) - 110; f.ax = cs(b); f.ay = (sn(b) * 10) >> 4; f.az = (sn(b) * 12) >> 4; f.th = 0; f.w = w; }
// a slab in the air snaps along a groove
function snap(s, f) {
  let g = null; for (let i = 0; i < NP; i++) if (!s.P[i].on) { g = s.P[i]; break; }
  if (!g) return;
  turn(f.A, f.ax, f.ay, f.az, f.th); for (let i = 0; i < 9; i++) f.A[i] = g.A[i] = RT[i];
  const side = f.cn >= f.rn ? 0 : 1, n = side ? f.rn : f.cn, h = n >> 1, a = side ? f.v0 : f.u0, b = side ? f.v1 : f.u1, m = a + tdiv((b - a) * h, n);
  g.on = 1; g.l = f.l; g.hit = f.hit; g.cn = f.cn; g.rn = f.rn; g.u0 = f.u0; g.u1 = f.u1; g.v0 = f.v0; g.v1 = f.v1;
  if (side) { f.rn = h; g.rn = n - h; f.v1 = m; g.v0 = m; } else { f.cn = h; g.cn = n - h; f.u1 = m; g.u0 = m; }
  const R = side * 3, x = f.x, y = f.y, z = f.z; // the middles of the halves, along that axis of the slab
  for (let i = 0; i < 2; i++) {
    const p = i ? g : f, o = i ? (m - a) * 128 : -(b - m) * 128, dx = (RT[R] * o) >> 14, dy = (RT[R + 1] * o) >> 14, dz = (RT[R + 2] * o) >> 14;
    p.x = x + dx; p.y = y + dy; p.z = z + dz;
    if (i) { p.vx = f.vx; p.vy = f.vy; p.vz = f.vz; }
  }
  const px = RT[R] >> 9, py = RT[R + 1] >> 9, pz = RT[R + 2] >> 9, w = f.w; // and they part
  f.vx -= px; f.vy -= py; f.vz -= pz; g.vx += px; g.vy += py; g.vz += pz;
  spin(s, f, w + (w < 0 ? -1 : 1) * rnd(s, 5)); spin(s, g, w + (w < 0 ? 1 : -1) * rnd(s, 7));
  f.fuse = 6 + rnd(s, 16); g.fuse = 6 + rnd(s, 16);
}
const at = (s, i) => s.L[(s.first + i) % NL]; // 0 is the front one, 3 the last that can be seen, 4 and 5 are only in the air
function ready(s, L, e) { design(s, L); grid(s, L); L.gone.fill(0); L.e = e; L.sl = 0; }
function tick(s) {
  s.t++;
  const go = 70 + ((sn(s.t * 3) * 22) >> 14) + ((sn(s.t * 7) * 14) >> 14); // the hands go down in pushes
  for (let i = 0; i < 4; i++) {
    const L = at(s, i); L.e += go; if (i > 2 || L.e < -40 * 256) continue;
    L.sl = ((s.k3 * 200) >> 8) + ((sn(s.t * 2 + L.seed) * 34) >> 14); // and rock the blade
    for (let c = 0; c < L.nc; ) {
      if (L.gone[c] >= L.nr) { c++; continue; }
      clump(s, L, c, L.gone[c]);
      const end = CL[0] + CL[2], y = L.YB[CL[1] + CL[3]] * 256;
      if (c === CL[0] && loose(L) && edge(L, L.XB[c]) >= y && edge(L, L.XB[end]) >= y) { release(s, (s.first + i) % NL, L); for (; c < end; c++) L.gone[c] += CL[3]; } else c++;
    }
  }
  if (at(s, 0).e > (H + 40) * 256) { s.first = (s.first + 1) % NL; ready(s, at(s, 3), at(s, 2).e - GAP); }
  paint(at(s, 3), 2);
  for (let i = 0; i < NP; i++) {
    const f = s.P[i]; if (!f.on) continue;
    f.vy += 9; f.x += f.vx; f.y += f.vy; f.z += f.vz; f.th += f.w;
    if (f.y > (H + 30) * 256) { f.on = 0; continue; }
    const own = (f.l - s.first + NL) % NL;
    if (!f.hit && own < 4) for (let j = own - 1; j >= 0; j--) { // the ledge of a layer in front
      const L = at(s, j), y = edge(L, f.x >> 8) - 4 * 256;
      if (f.y > y && f.y < y + 12 * 256) {
        f.hit = 1;
        if (f.z < s.d * 2) { f.vy = -((f.vy * (80 + rnd(s, 60))) >> 8); f.vz += 50 + rnd(s, 40); f.vx += L.sl + rnd(s, 61) - 30; f.w = -f.w; f.fuse = 0; }
      }
    }
    if (f.cn * f.rn > 1 && --f.fuse < 0) snap(s, f);
  }
}
function size(s) { // of a cell, for the knobs
  const i = s.k2 >> 8, c = CELL[i] + (((CELL[Math.min(4, i + 1)] - CELL[i]) * (s.k2 & 255)) >> 8), g = 256 + ((iabs(s.k1) * 220) >> 8), low = (c * 230) >> 8;
  const cw = s.k1 < 0 ? tdiv(c * 256, g) : (c * g) >> 8, ch = s.k1 < 0 ? (low * g) >> 8 : tdiv(low * 256, g);
  if (cw === s.cw && ch === s.ch) return;
  s.cw = cw; s.ch = ch; s.d = (c * 240) >> 8; s.tall = clip((ch >> 8) + 9, 17, 26); // the blade is taller than what is on it
  if (!s.init) return;
  for (let i = 0; i < 4; i++) { const L = at(s, i); grid(s, L); regrip(s, L); }
}
function regrip(s, L) { // the pieces the blade has passed are gone, whatever they are now
  L.gone.fill(0);
  for (let c = 0; c < L.nc; c++) { const e = Math.min(edge(L, L.XB[c]), edge(L, L.XB[c + 1])); while (L.gone[c] < L.nr && L.YB[L.gone[c] + 1] * 256 <= e) L.gone[c]++; }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, lo, hi) => clip(Math.floor(v * 256 + 0.5), lo, hi);
  s.k1 = kn(kv[0], -256, 256); s.k2 = kn(kv[1], 0, 1024); s.k3 = kn(kv[2], -256, 256); s.k4 = kn(kv[3], -256, 256);
  size(s);
  if (!s.init) {
    s.init = 1; s.rs = rnd32() | 1;
    for (let i = 0; i < 4; i++) { const L = at(s, i); ready(s, L, -12 * 256 - i * GAP); paint(L, H); }
    for (let i = 0; i < 90; i++) tick(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}
const FB = new Uint32Array(N), OR = new Uint8Array(NP), TP = [0, 1, 2, 3].map(() => new Int16Array(W)), V = new Int32Array(9), three = () => new Int32Array(3);
const EO = three(), HF = three(), nx = three(), ny = three(), n0 = three(), lu = three(), PP = three(), QQ = three(), BB = three(), CC = three(), SS = three(), DU = three(), EU = three(), BU = three(), DV = three(), EV = three(), BV = three();
const wear = (c, r) => (Math.imul(c * 7 + r * 13, 11) & 31); // no two dice quite as bright
// how bright the face is by the edges of its cell: the groove, the lit edge, the dark one
const shade = (cx, cy, j) => (cx === 0 || cy === 0 ? 70 : cx === 1 || cy === 1 ? 256 : cx === 3 || cy === 3 ? 180 : FLAT + 10 - j);
// A box on the panel: the layer it is of, its middle, its axes, the LEDs of the face it was, how much nearer it is, and where its shadow falls.
// The eye looks along z, so a face of the box is a plane z = nx x + ny y + n0 over the panel. The nearest of the three that turn this way is the one that is seen, and
// what is left of the panel by the three pairs of them is the box. Every pair is a distance in LEDs, so the same three numbers give the outline, the ridges and the soft edge.
function box(L, cx, cy, A, u0, v0, u1, v1, d, near, sx, sy, dark) {
  HF[0] = ((u1 - u0) * near) >> 1; HF[1] = tdiv((v1 - v0) * near * 32, CT >> 8); HF[2] = (d * near) >> 9;
  const fx = 128 - cx, fy = 128 - cy, bu = tdiv(65536, near), bv = (bu * CT) >> 14, F = Math.floor;
  let ex = 128, ey = 128;
  for (let i = 0; i < 3; i++) {
    const a = A[i * 3 + 1], b = A[i * 3 + 2], x = A[i * 3], y = (a * CT + b * ST) >> 14, z = (b * CT - a * ST) >> 14, g = z < 0 ? -1 : 1, mz = Math.max(z * g, 256); EO[i] = z * g < 256 ? 1 : 0;
    V[i * 3] = x; V[i * 3 + 1] = y; V[i * 3 + 2] = z; ex += (iabs(x) * HF[i]) >> 14; ey += (iabs(y) * HF[i]) >> 14;
    nx[i] = tdiv(-x * g * 16384, mz); ny[i] = tdiv(-y * g * 16384, mz); n0[i] = tdiv(HF[i] * 65536, mz);
    lu[i] = clip(110 + ((g * (z * 43 - y * 46 - x * 34)) >> 14), 40, 170);
  }
  for (let k = 0; k < 3; k++) {
    // a side that is edge on is never the one that is seen, and is an outline by itself
    const i = k === 0 ? 1 : 0, j = k === 2 ? 1 : 2, a = EO[j] && !EO[i] ? 0 : 1, b = EO[i] ? 0 : 1, p = nx[i] * a - nx[j] * b, q = ny[i] * a - ny[j] * b, n = Math.max(256, isqrt((p >> 6) * (p >> 6) + (q >> 6) * (q >> 6)));
    PP[k] = tdiv(p * 512, n) * 2; QQ[k] = tdiv(q * 512, n) * 2; BB[k] = F((PP[k] * fx + QQ[k] * fy) / 256);
    CC[k] = EO[i] ? 1 << 28 : EO[j] ? -(1 << 28) : tdiv((n0[i] - n0[j]) * 128, n) * 128; SS[k] = tdiv((n0[i] * a + n0[j] * b) * 128, n) * 128 + 32896; // half a LED more, and it covers whole LEDs whole
  }
  for (let i = 0; i < 3; i++) { // where on the picture a LED of each face is
    DU[i] = ((V[0] + F((V[2] * nx[i]) / 16384)) * bu) >> 6; EU[i] = ((V[1] + F((V[2] * ny[i]) / 16384)) * bu) >> 6;
    DV[i] = ((V[3] + F((V[5] * nx[i]) / 16384)) * bv) >> 6; EV[i] = ((V[4] + F((V[5] * ny[i]) / 16384)) * bv) >> 6;
    BU[i] = (u0 + u1) * 32768 + ((F((V[2] * n0[i]) / 16384) * bu) >> 2) + F((DU[i] * fx + EU[i] * fy) / 256);
    BV[i] = (v0 + v1) * 32768 + ((F((V[5] * n0[i]) / 16384) * bv) >> 2) + F((DV[i] * fx + EV[i] * fy) / 256);
  }
  const ulo = clip(u0, 0, W - 1), uhi = clip(u1 - 1, 0, W - 1), vlo = clip(v0, 0, H - 1), vhi = clip(v1 - 1, 0, H - 1);
  // the grooves show on the front while they run along the LEDs, and fade as it turns: across them they would be a row of broken dots
  const front = V[8] < 9000 ? 0 : clip((4700 - Math.max(iabs(V[1]), iabs(V[3]))) >> 4, 0, 256), x0 = (cx - ex) >> 8, x1 = (cx + ex) >> 8, y0 = (cy - ey) >> 8, y1 = (cy + ey) >> 8;
  if (dark) for (let y = Math.max(y0, -sy); y <= Math.min(y1, H - 1 - sy); y++) for (let x = Math.max(x0, -sx); x <= Math.min(x1, W - 1 - sx); x++) {
    const c = clip(Math.min(SS[0] - iabs(BB[0] + PP[0] * x + QQ[0] * y), SS[1] - iabs(BB[1] + PP[1] * x + QQ[1] * y), SS[2] - iabs(BB[2] + PP[2] * x + QQ[2] * y)) >> 8, 0, 256), p = (y + sy) * W + x + sx;
    if (c) FB[p] = dim(FB[p], 256 - ((c * dark) >> 8));
  }
  for (let y = Math.max(y0, 0); y <= Math.min(y1, H - 1); y++) for (let x = Math.max(x0, 0); x <= Math.min(x1, W - 1); x++) {
    const l0 = BB[0] + PP[0] * x + QQ[0] * y, l1 = BB[1] + PP[1] * x + QQ[1] * y, l2 = BB[2] + PP[2] * x + QQ[2] * y;
    const cov = Math.min(256, Math.min(SS[0] - iabs(l0), SS[1] - iabs(l1), SS[2] - iabs(l2)) >> 8); if (cov <= 0) continue;
    const g0 = l0 + CC[0], g1 = l1 + CC[1], g2 = l2 + CC[2]; let i = 2, e = Math.min(g0, g1); // the face, and how far it is to its nearest ridge
    if (g1 <= 0 && g2 <= 0) { i = 0; e = Math.min(-g1, -g2); } else if (g0 <= 0) { i = 1; e = Math.min(-g0, g2); }
    const tx = clip((BU[i] + DU[i] * x + EU[i] * y) >> 16, ulo, uhi), ty = clip((BV[i] + DV[i] * x + EV[i] * y) >> 16, vlo, vhi), p = y * W + x;
    const k = Math.min(256, (lu[i] * (FLAT * 256 + (i === 2 ? (shade(L.CX[tx], L.CY[ty], wear(L.CI[tx], L.RI[ty])) - FLAT) * front : 0))) >> 15);
    const own = L.ramp[L.pic[ty * W + tx]];
    if (cov < 256) { FB[p] = dim(FB[p], 256 - cov) + dim(own, (k * cov) >> 8); continue; }
    e = 230 - (e >> 8); FB[p] = e > 0 ? mix(dim(own, k), 0xffffff, Math.min(e, 230) >> 1) : dim(own, k); // the edge where two of its faces meet
  }
}
function steel(x, d, up, e) { // the blade, d LEDs down from its back and up from its edge
  if (up < 2) return 0xe8f4ff;
  const g = (x * 9 + d * 6 + (e >> 5)) & 255;
  let c = d < 2 ? 0x1c2234 : d < 3 ? 0xd2dcf0 : mix(0x46526e, 0xa0aeca, d * 9);
  if (g < 46) c = mix(c, 0xffffff, g < 8 || g > 38 ? 70 : 170);
  return c;
}
const rake = (s, i) => at(s, i - 1).e - 44 * 256 - iabs(s.k3) * 9; // how far down the comb on a layer is
const BRASS = [0xffd878, 0xd89a30, 0xa86818, 0x40240c];
function faces(s) {
  for (let i = 0; i < 3; i++) { // the first LED of each column that still stands and does not lean
    const L = at(s, i);
    for (let c = 0; c < L.nc; c++) { let r = L.gone[c]; if (r < L.nr) { clump(s, L, c, r); if (past(L) && loose(L)) r += CL[3]; } const y = r >= L.nr ? H : L.YB[r]; for (let x = Math.max(0, L.XB[c]); x < Math.min(W, L.XB[c + 1]); x++) TP[i][x] = y; if (r > L.gone[c] && L.XB[c] >= 0) TP[i][L.XB[c]] = L.YB[L.gone[c]]; }
  }
  for (let i = 0; i < 4; i++) {
    const L = at(s, i), comb = i ? rake(s, i) : 1 << 20; // the face behind a blade is scored again once it has gone by
    for (let y = 0; y < H; y++) {
      const r = L.RI[y], cy = L.CY[y], g = (q) => tdiv((comb - 512 - L.YB[q] * 256) * W, s.ch), a = g(r), b = g(r + 1), up = r & 1;
      for (let x = 0; x < W; x++) {
        if (i < 3 && y < TP[i][x]) continue; let hid = 0; for (let j = 0; j < i; j++) if (y >= TP[j][x]) hid = 1; if (hid) continue;
        for (let j = 0; j < i; j++) { const B = at(s, j), e = (edge(B, x) + 128 >> 8) - y; if (e >= 0 && e < s.tall) { hid = 1; FB[y * W + x] = steel(x, s.tall - 1 - e, e, B.e); break; } } if (hid) continue;
        let k = FLAT + 10;
        if (y * 256 < comb) { const under = (up ? x : W - 1 - x) < b, over = under || (up ? W - 1 - x : x) < a; k = shade(L.CX[x], cy === 0 || cy === 1 ? (over ? cy : 2) : cy === 3 && !under ? 2 : cy, under ? wear(L.CI[x], r) : 0); }
        FB[y * W + x] = dim(L.ramp[L.pic[y * W + x]], k);
      }
    }
  }
  for (let i = 1; i < 4; i++) { // the combs, and the wheel that goes to and fro behind each
    const L = at(s, i), comb = rake(s, i), cy = comb >> 8; if (cy < -4) continue;
    for (let q = -3; q < 4; q++) { const y = cy + q; if (y >= 0 && y < H) for (let x = 0; x < W; x++) if (q >= 0) FB[y * W + x] = BRASS[q]; else if (L.CX[x] === 0) FB[y * W + x] = 0xf0f4ff; }
    for (let r = L.nr, a = 0; r >= 0 && a <= 0; r--) { // the lowest row it has begun
      a = Math.min(W - 1, tdiv((comb - 512 - L.YB[r] * 256) * W, s.ch)); if (a <= 0 || (r === L.nr && a === W - 1)) continue;
      const wx = r & 1 ? W - 1 - a : a, wy = L.YB[r];
      for (let y = Math.max(0, wy - 4); y <= Math.min(H - 1, wy + 4); y++) for (let x = Math.max(0, wx - 4); x <= Math.min(W - 1, wx + 4); x++) { const q = (x - wx) * (x - wx) + (y - wy) * (y - wy); if (q <= 17) FB[y * W + x] = BRASS[q > 10 || q < 3 ? 3 : q < 6 ? 1 : 0]; }
    }
  }
}
export function draw(display, params) {
  const s = params.st;
  faces(s);
  for (let i = 2; i >= 0; i--) { // what the blade is behind leans out
    const L = at(s, i);
    for (let c = 0; c < L.nc; c++) {
      if (L.gone[c] >= L.nr) continue; clump(s, L, c, L.gone[c]); const p = past(L); if (!p || c !== CL[0] || !loose(L)) continue;
      const u0 = L.XB[c] + 1, u1 = L.XB[c + CL[2]], v0 = L.YB[CL[1]] + 1, v1 = L.YB[CL[1] + CL[3]]; if (v0 >= H) continue;
      const th = lean(p); turn(A0, 16384, 0, 0, th);
      const z = foot(s, v1 - v0, th);
      box(L, (u0 + u1) * 128, (v0 + v1) * 128 + ((z * ST) >> 14), RT, u0, v0, u1, v1, s.d, 256, 0, 0, 0);
    }
  }
  let n = 0; // the pieces, the nearest last
  for (let i = 0; i < NP; i++) if (s.P[i].on) { let j = n++; for (; j > 0 && s.P[OR[j - 1]].z > s.P[i].z; j--) OR[j] = OR[j - 1]; OR[j] = i; }
  for (let i = 0; i < n; i++) {
    const f = s.P[OR[i]], up = (f.z * ST) >> 14; turn(f.A, f.ax, f.ay, f.az, f.th);
    box(s.L[f.l], f.x, f.y + up, RT, f.u0, f.v0, f.u1, f.v1, s.d, clip(256 + (f.z >> 7), 256, 360), (f.z + 256) >> 9, ((f.z >> 2) + 640 - up) >> 8, 96);
  }
  for (let p = 0; p < N; p++) { const c = FB[p]; display.setPixel(p & 63, p >> 6, c >> 16, (c >> 8) & 255, c & 255); }
}
