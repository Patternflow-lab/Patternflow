// ===== Patternflow pattern =====
// Title:   Drawn Out
// Family:  stringpull
// Idea:    A string soaked in paint is laid on dark paper in loops and then pulled away by its tail, and because a pulled string takes the shortest way out every loop closes as it goes, so the string sweeps a silk petal out of each loop and is gone.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: string-pull painting, the studio craft of drawing an inked string out from under a pressed sheet, pattern round 663
// Round:   663
// ===============================
// @matrix 64x128
// @knobs Coil=-1..1, Strings=1..5, Tug=-1..1, Soak=-1..1
//
// Knob 1: Coil. How the string is laid. At -1 in a few wide bends that leave long leaves; at 1 in tight turns that leave a row of small round shells.
// Knob 2: Strings. How many strings are laid at once, one to five. One is long and leaves petals as wide as the panel; five are short and leave a bunch.
// Knob 3: Tug. How hard the tail is pulled. At -1 the string slides out along its own groove and leaves thin ribbons; at 1 every loop snaps shut and leaves a full petal.
// Knob 4: Soak. How much paint the string carries. At -1 it runs dry and leaves the marks of its twist one by one; at 1 the paint lies thick and smooth.
//
// String-pull painting is done with a string soaked in paint. It is laid on paper in loops with its tail hanging over the edge, a second sheet is pressed on top, and the tail is pulled. A pulled string takes the shortest way out, so each loop shrinks as it is drawn, and because it is wet it smears the paper from where the loop was to where it closed. What is left looks like silk petals. Nobody draws them. The loops and the pull do.
// Here the top sheet is left off, so the string can be seen at work. A string is a chain of up to 150 points two and a half LEDs apart. Every tick the tail is moved on, each point is drawn towards the middle of its two neighbours, and the chain is taken up to its length again from the tail back. A string that goes round a bend rubs, so a bend pulls the next one less for every radian the string has turned since the hand. That is why the loops close one after another, from the tail to the head.
// Between two ticks each link of the chain sweeps a thin four-sided patch of paper, and the patch is filled with paint. The slower the link went, the thicker the paint. The colour runs from one dye at the tail to another at the head. A patch keeps the direction of its link too, as the cosine and sine of twice the angle, and that is what shines: silk is bright where its threads lie across the lamp, and the lamp swings to and fro every twenty-seven seconds while it wanders over the sheet. The paper is kept in half LEDs and shown four at a time.
// A sheet takes two or three throws of string. Then it is drawn off towards the hand that pulled, the next one is already lying under it, and the pull comes from another side.
//
const W = 64, H = 128, N = W * H;
const CW = 128, CH = 256, CN = CW * CH; // the paper in half LEDs
const MN = 150, MS = 5; // points in the longest string, and strings at once
const TICK = 16667; // 60 ticks a second
const D = 2560; // between two points, 1024 to the LED
const PLAN = 0, LAY = 1, BEAT = 2, PULL = 3, REST = 4;
const SLIDE_T = 54; // ticks a finished sheet takes to go
const WIPE_T = 40; // and ticks the paper under it takes to be wiped
// Bhaskara's sine, 1024 to the turn, Q14. Angles are 65536 to the turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q; SIN[i + 512] = -q; }
const sn = (a) => SIN[(a >> 6) & 1023], cs = (a) => SIN[((a >> 6) + 256) & 1023];
const tdiv = (a, b) => (a / b) | 0;
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function isqrt(n) { let r = 0, b = 1 << 30; while (b > n) b >>= 2; while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; } return r; }
// how much of the pull is left when the string has turned so many 16ths of a radian, Q8
const CAP = new Int32Array(512);
{ let v = 65536; for (let i = 0; i < 512; i++) { CAP[i] = v >> 8; v = Math.floor((v * 65046) / 65536); } }
const COUNT = [150, 124, 104, 90, 78]; // points in each string, by how many strings there are
const RAD = [20, 16, 13, 11, 9]; // and how wide a loop is, LEDs
// sheets: the paper, then three dyes, each from the tail to the head
const SHEETS = [
  [0x000000, 0xff3a5e, 0xffb43c, 0x2a5cff, 0x40e8d8, 0xb43cff, 0xff78b4],
  [0x2a0624, 0xff7a1e, 0xffe678, 0xe0207a, 0xff9ab0, 0x12a0b4, 0xa0f0dc],
  [0x02262a, 0x14b478, 0xe6f06e, 0xf0508c, 0xffc8a0, 0x1e6ee6, 0x8cdcff],
  [0x1c1040, 0x6e3cff, 0xf08cff, 0xff4632, 0xffb450, 0x00b4c8, 0xc8ffdc],
  [0x3a0a0e, 0xf02846, 0xffa08c, 0xffaa14, 0xfff0a0, 0x7832dc, 0xf0a0f0],
  [0x081038, 0xfa5a14, 0xffdc82, 0x1450f0, 0x78c8ff, 0xf0f0ff, 0x6e96ff],
  [0x0c1c60, 0xffffff, 0xffc83c, 0xff5a3c, 0xffd2b4, 0x28c8ff, 0xdcffff],
  [0x044038, 0xffe6a0, 0xff8c1e, 0xf0f0dc, 0x8ce6c8, 0xdc1e50, 0xff9678],
  [0x000000, 0xe6e6ff, 0x5a64c8, 0xdc1428, 0xff8c78, 0xfff0d2, 0xc89650],
  [0x34104a, 0xffd23c, 0xff6e78, 0x32dcaa, 0xf0ffb4, 0xff50c8, 0xffc8f0],
];
function newState() {
  return {
    init: 0, acc: 0, rs: 1, t: 0, k1: 0, k2: 512, k3: 0, k4: 15,
    X: new Int32Array(MN * MS), Y: new Int32Array(MN * MS),
    n: 2, cnt: 112, seed: new Int32Array(MS), dye: new Int32Array(MS), pulled: new Int32Array(MS), go: new Int32Array(MS), done: new Int32Array(MS), dir: new Int32Array(MS), age: new Int32Array(MS),
    phase: PLAN, then: LAY, pj: 0, pt: 0, sheet: 0, next: 0, off: 0, slide: 0, wiped: 0, last: 0, hurry: 0, p1: 0, kind: 0, throws: 0, dyeAt: 0,
    occ: new Int32Array(32), gx: new Int32Array(MS), gy: new Int32Array(MS), sway: new Int32Array(MS),
    CO: new Uint32Array(CN), // RGB 8:8:8
    CC: new Int8Array(CN), CS: new Int8Array(CN),
    PX: new Uint32Array(N), PC: new Int8Array(N), PS: new Int8Array(N),
    QX: new Uint32Array(N), QC: new Int8Array(N), QS: new Int8Array(N), // the sheet going
    dirty: new Uint8Array(N), list: new Uint16Array(N), nl: 0,
    OV: new Uint8Array(N), OJ: new Uint8Array(N),
  };
}
const rnd = (s, m) => { let r = s.rs; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; s.rs = r; return (r >>> 16) % m; };

const G = { r: 1 };
const gr = (m) => { let r = G.r; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; G.r = r; return (r >>> 16) % m; };
// lays string j out from its seed; gives back how far it strays off the panel
function gen(s, j, seed, mark) {
  G.r = seed | 1; gr(9); gr(9);
  const n = s.cnt, o = j * MN, X = s.X, Y = s.Y, k1 = s.k1 + 256, occ = s.occ;
  const R0 = RAD[s.n - 1], gx = s.gx[j], gy = s.gy[j];
  let x, y, a;
  const sp = tdiv((j * 2 + 1 - s.n) * 20, s.n), e = s.kind === 3 ? (j + s.throws) & 1 : s.kind === 2 ? 2 + ((j + s.throws) & 1) : s.kind;
  if (e === 0) { x = 32 + sp + gr(15) - 7; y = 133; a = -16384; }
  else if (e === 1) { x = 32 + sp + gr(15) - 7; y = -5; a = 16384; }
  else if (e === 2) { x = -5; y = 64 + sp * 2 + gr(49) - 24; a = 0; }
  else { x = 69; y = 64 + sp * 2 + gr(49) - 24; a = 32768; }
  s.dir[j] = a + 32768;
  x *= 1024; y *= 1024;
  const sway = (700 + gr(900)) * (gr(2) * 2 - 1), sw0 = gr(256), sw1 = 1500 + gr(1400);
  let left = 0, bend = 0, grow = 0, el = 0, eph = 0, eh = 1, tw = 0, stray = 0, sign = 0, loops = 0, lead = 1, arc = 0;
  const T0 = 17000 + ((k1 * 66000) >> 9); // how far a loop turns, 65536 a turn
  for (let i = 0; i < n; i++) {
    X[o + i] = x; Y[o + i] = y;
    const lx = x >> 10, ly = y >> 10;
    if (mark && !lead) occ[(clip(ly, 0, 127) >> 4) * 4 + (clip(lx, 0, 63) >> 4)]++;
    if (!lead) stray += Math.max(0, 3 - lx, lx - 60) + Math.max(0, 5 - ly, ly - 122);
    if (lead) {
      const dx = gx - lx, dy = gy - ly, d2 = dx * dx + dy * dy;
      const cr = (cs(a) * dy - sn(a) * dx) >> 10, dt = cs(a) * dx + sn(a) * dy;
      bend = (dt < 0 ? (cr < 0 ? -1500 : 1500) : clip(cr * 3, -1300, 1300)) + ((sway * sn(sw0 * 256 + i * sw1)) >> 14);
      left = 1;
      if (d2 < 150 || i * 9 > n * 4) { lead = 0; left = 0; arc = 0; }
    }
    if (!lead && left <= 0) {
      if (arc) { arc = 0; left = 2 + gr(4) + ((512 - k1) >> 6); bend = -(bend >> 2); grow = 0; }
      else {
        arc = 1;
        const r = Math.max(5, tdiv(R0 * (340 - ((k1 * 150) >> 9)) * (75 + gr(60)), 256 * 100)); // LEDs
        const nx = -sn(a), ny = cs(a);
        let bc = 1 << 30, bs = 1;
        for (let q = -1; q <= 1; q += 2) {
          const cx = lx + ((q * nx * r) >> 14), cy = ly + ((q * ny * r) >> 14);
          let c = gr(20) + (q === sign ? 10 : 0);
          c += Math.max(0, r + 2 - cx, cx + r - 61) * 12 + Math.max(0, r + 4 - cy, cy + r - 120) * 9;
          c += occ[(clip(cy, 0, 127) >> 4) * 4 + (clip(cx, 0, 63) >> 4)] * 2;
          if (c < bc) { bc = c; bs = q; }
        }
        sign = bs;
        bend = bs * tdiv(26077, r); // 65536 / 2 pi * 2.5 LEDs
        left = tdiv(T0 + gr(12000), iabs(bend)) + 1; loops++;
        grow = gr(3) - 1; el = 60 + gr(110); eph = gr(256) << 8; eh = 1 + gr(2); tw = 0;
      }
    }
    if (arc && !lead) { a += (bend * (256 + ((el * sn(tw * eh + eph)) >> 14))) >> 8; tw += bend; bend += (bend * grow) >> 5; }
    else a += bend;
    left--;
    x += (cs(a) * D) >> 14; y += (sn(a) * D) >> 14;
  }
  return stray;
}
function plan(s, j) {
  // where on the paper there is least so far, and the farther from the hand the better
  const e = s.kind === 3 ? (j + s.throws) & 1 : s.kind;
  let gb = 1 << 30, gc = 0;
  for (let c = 0; c < 32; c++) {
    const cy = c >> 2, far = e === 0 ? cy : e === 1 ? 7 - cy : 3;
    const v = s.occ[c] * 5 + rnd(s, 26) + far * 3 + (cy === 0 || cy === 7 ? 8 : 0);
    if (v < gb) { gb = v; gc = c; }
  }
  s.gx[j] = 14 + (gc & 3) * 12; s.gy[j] = 12 + (gc >> 2) * 15;
  let best = 1 << 30, bs = 0;
  const base = (rnd(s, 65536) << 14) | rnd(s, 16384);
  for (let c = 0; c < 6; c++) { const sd = base + c * 7919, v = gen(s, j, sd, 0); if (v < best) { best = v; bs = sd; } }
  s.seed[j] = bs;
  gen(s, j, bs, 1);
  s.sway[j] = rnd(s, 3) ? 0 : 3000 + rnd(s, 4000);
}
// how the strings of a throw lie is worked out one string a tick, and then the throw goes on to the phase it is for
function newThrow(s, then) {
  s.n = clip((s.k2 + 128) >> 8, 1, 5); s.cnt = COUNT[s.n - 1]; s.p1 = s.k1;
  for (let j = 0; j < s.n; j++) { s.dye[j] = s.dyeAt++ % 3; s.pulled[j] = 0; s.done[j] = 0; s.age[j] = 0; s.go[j] = 4 + j * 26 + rnd(s, 14); }
  s.phase = PLAN; s.then = then; s.pj = 0; s.throws++; s.hurry = 0;
}
// the halves of LEDs are wiped for the next sheet while the finished one, kept in whole LEDs, still lies there
function wipe(s, to) {
  const p = SHEETS[s.next][0];
  s.CO.fill(p, s.wiped, to); s.CC.fill(0, s.wiped, to); s.CS.fill(0, s.wiped, to);
  s.wiped = to;
}
// the finished sheet is drawn off towards the hand, and on the one under it the next strings are already being pulled
function newSheet(s) {
  if (s.wiped < CN) wipe(s, CN);
  s.wiped = 0;
  let t = s.PX; s.PX = s.QX; s.QX = t; t = s.PC; s.PC = s.QC; s.QC = t; t = s.PS; s.PS = s.QS; s.QS = t;
  s.PX.fill(SHEETS[s.next][0]); s.PC.fill(0); s.PS.fill(0);
  s.sheet = s.next; s.off = s.kind; s.slide = 1;
  s.kind = (s.kind + 1 + rnd(s, 3)) & 3;
  s.throws = 0; s.dyeAt = rnd(s, 3); s.occ.fill(0);
  newThrow(s, PULL);
}
const NS = SHEETS.length;
// one triangle of swept paper, corners in 16ths of a half LED
const Q = { c: 0, al: 0, c2: 0, s2: 0 };
function tri(s, ax, ay, bx, by, cx, cy) {
  let ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (!ar) return;
  if (ar < 0) { let t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; }
  const x0 = Math.max(0, (Math.min(ax, bx, cx) + 7) >> 4), x1 = Math.min(CW - 1, (Math.max(ax, bx, cx) - 8) >> 4);
  const y0 = Math.max(0, (Math.min(ay, by, cy) + 7) >> 4), y1 = Math.min(CH - 1, (Math.max(ay, by, cy) - 8) >> 4);
  if (x0 > x1 || y0 > y1) return;
  const e0 = ay - by, f0 = bx - ax, e1 = by - cy, f1 = cx - bx, e2 = cy - ay, f2 = ax - cx;
  const b0 = e0 > 0 || (e0 === 0 && f0 > 0) ? 0 : -1, b1 = e1 > 0 || (e1 === 0 && f1 > 0) ? 0 : -1, b2 = e2 > 0 || (e2 === 0 && f2 > 0) ? 0 : -1;
  const px = x0 * 16 + 8, py = y0 * 16 + 8;
  let r0 = e0 * (px - ax) + f0 * (py - ay) + b0, r1 = e1 * (px - bx) + f1 * (py - by) + b1, r2 = e2 * (px - cx) + f2 * (py - cy) + b2;
  for (let y = y0; y <= y1; y++) {
    let w0 = r0, w1 = r1, w2 = r2;
    for (let x = x0; x <= x1; x++) {
      if ((w0 | w1 | w2) >= 0) dab(s, x, y);
      w0 += e0 * 16; w1 += e1 * 16; w2 += e2 * 16;
    }
    r0 += f0 * 16; r1 += f1 * 16; r2 += f2 * 16;
  }
}
function dab(s, x, y) {
  const i = y * CW + x, al = Q.al, be = 256 - al, o = s.CO[i], c = Q.c;
  s.CO[i] = ((((o & 0xff00ff) * be + (c & 0xff00ff) * al) >>> 8) & 0xff00ff) | ((((o & 0xff00) * be + (c & 0xff00) * al) >>> 8) & 0xff00);
  s.CC[i] = (s.CC[i] * be + Q.c2 * al) >> 8;
  s.CS[i] = (s.CS[i] * be + Q.s2 * al) >> 8;
  const l = (y >> 1) * W + (x >> 1);
  if (!s.dirty[l]) { s.dirty[l] = 1; s.list[s.nl++] = l; }
}
function settle(s) {
  for (let k = 0; k < s.nl; k++) {
    const l = s.list[k], i = (l >> 6) * 2 * CW + (l & 63) * 2;
    s.dirty[l] = 0;
    const a = s.CO[i], b = s.CO[i + 1], c = s.CO[i + CW], d = s.CO[i + CW + 1];
    const rb = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff), g = (a & 0xff00) + (b & 0xff00) + (c & 0xff00) + (d & 0xff00);
    s.PX[l] = ((rb >>> 2) & 0xff00ff) | ((g >>> 2) & 0xff00);
    s.PC[l] = (s.CC[i] + s.CC[i + 1] + s.CC[i + CW] + s.CC[i + CW + 1]) >> 2;
    s.PS[l] = (s.CS[i] + s.CS[i + 1] + s.CS[i + CW] + s.CS[i + CW + 1]) >> 2;
  }
  s.nl = 0;
}
const mix = (a, b, k) => { const z = 256 - k; return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00); };
const OX = new Int32Array(MN), OY = new Int32Array(MN);
// a string with more paint than it can hold prints the line it was laid in before it moves, a quarter of it a tick
function blot(s, j, k) {
  const o = j * MN, w = s.k4 * 7, P = SHEETS[s.sheet], c0 = P[1 + s.dye[j] * 2], c1 = P[2 + s.dye[j] * 2]; // 1024ths of a LED
  if (w < 256) return;
  Q.al = 256;
  let px = 0, py = 0, qx = 0, qy = 0;
  const from = Math.max(0, ((s.cnt * k) >> 2) - 1), to = (s.cnt * (k + 1)) >> 2;
  for (let i = from; i < to; i++) {
    const x = s.X[o + i], y = s.Y[o + i], i0 = i ? i - 1 : 0, i1 = i < s.cnt - 1 ? i + 1 : i;
    const dx = s.X[o + i1] - s.X[o + i0], dy = s.Y[o + i1] - s.Y[o + i0], l = Math.max(1, isqrt(dx * dx + dy * dy)), nx = tdiv(-dy * w, l), ny = tdiv(dx * w, l);
    const ax = (x + nx) >> 5, ay = (y + ny) >> 5, bx = (x - nx) >> 5, by = (y - ny) >> 5;
    if (i > from) {
      const l2 = Math.max(1, (dx * dx + dy * dy) >> 7);
      Q.c = mix(c0, c1, tdiv(i * 256, s.cnt)); Q.c2 = clip(tdiv(dx * dx - dy * dy, l2), -127, 127); Q.s2 = clip(tdiv(2 * dx * dy, l2), -127, 127);
      tri(s, px, py, ax, ay, bx, by); tri(s, px, py, bx, by, qx, qy);
    }
    px = ax; py = ay; qx = bx; qy = by;
  }
}
function pull(s, j) {
  const n = s.cnt, o = j * MN, X = s.X, Y = s.Y;
  const v = Math.min(1750, 260 + s.age[j] * (s.hurry ? 60 : 22));
  s.age[j]++;
  for (let i = 0; i < n; i++) { OX[i] = X[o + i]; OY[i] = Y[o + i]; }
  // the pull draws every bend in, the bends nearest the hand hardest, and the string slides up its own groove
  const ten = 4 + (((s.k3 + 256) * 110) >> 9), f = tdiv(v * 256, D), rub = 256 - ((s.k3 * 216) >> 8);
  for (let it = 0; it < 2; it++) {
    let turn = 0, px = X[o], py = Y[o];
    for (let i = 1; i < n - 1; i++) {
      const qx = X[o + i], qy = Y[o + i], ax = qx - px, ay = qy - py, bx = X[o + i + 1] - qx, by = Y[o + i + 1] - qy;
      turn += ((iabs(ax * by - ay * bx) >> 10) * 41) >> 10;
      const k = (ten * CAP[Math.min(511, (turn * rub) >> 12)]) >> 8;
      X[o + i] = qx + ((k * (bx - ax) + 128) >> 8); Y[o + i] = qy + ((k * (by - ay) + 128) >> 8);
      px = qx; py = qy;
    }
  }
  for (let i = n - 1; i > 0; i--) {
    X[o + i] += ((X[o + i - 1] - X[o + i]) * f + 128) >> 8; Y[o + i] += ((Y[o + i - 1] - Y[o + i]) * f + 128) >> 8;
  }
  const hand = s.dir[j] + ((s.sway[j] * sn(s.age[j] * 900)) >> 14);
  X[o] += (v * cs(hand)) >> 14; Y[o] += (v * sn(hand)) >> 14;
  for (let i = 1; i < n; i++) {
    const dx = X[o + i] - X[o + i - 1], dy = Y[o + i] - Y[o + i - 1], l2 = dx * dx + dy * dy;
    if (l2 > D * D) { const l = isqrt(l2); X[o + i] = X[o + i - 1] + tdiv(dx * D, l); Y[o + i] = Y[o + i - 1] + tdiv(dy * D, l); }
  }
  s.pulled[j] += v;
  const P = SHEETS[s.sheet], c0 = P[1 + s.dye[j] * 2], c1 = P[2 + s.dye[j] * 2];
  let live = 0;
  // Soak: what a tick lays down, how deep and how wide the bare gaps between two marks of the twist are, and how far apart the marks
  const wet = s.k4 + 256, dry = 512 - wet;
  const load = 240 + ((wet * 300) >> 9), deep = (dry * dry) >> 10, turns = 40 - ((dry * 18) >> 9);
  const bare = ((dry * 150) >> 9) - 130 + ((Math.min(256, tdiv(s.pulled[j], n * 10)) * dry) >> 10);
  for (let i = 0; i < n - 1; i++) {
    const x0 = OX[i], y0 = OY[i], x1 = OX[i + 1], y1 = OY[i + 1], x2 = X[o + i + 1], y2 = Y[o + i + 1], x3 = X[o + i], y3 = Y[o + i];
    if (x2 > -2048 && x2 < 67584 && y2 > -2048 && y2 < 133120) live = 1; else if (x3 < -4096 || x3 > 69632 || y3 < -4096 || y3 > 135168) continue;
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const sd = iabs((x3 + x2 - x0 - x1) * dy - (y3 + y2 - y0 - y1) * dx) >> 12; // how far it went sideways
    if (sd < 6) continue;
    // the twist of the string prints as it turns over; where it hardly moves the marks run into one
    const wave = sn(((s.pulled[j] * turns) >> 4) + i * 700) >> 6, amp = Math.min(256, sd * 2), rib = (wave * amp) >> 8; // -256..256
    const gap = 256 - clip((wave - bare) * 3, 0, 256);
    let al = tdiv(load * 300, sd + 150);
    al = (Math.min(al, 256, (sd - 6) * 9) * (256 - ((((gap * amp) >> 8) * deep) >> 8))) >> 8;
    Q.al = clip(al, 0, 256);
    if (!Q.al) continue;
    Q.c = mix(c0, c1, tdiv(i * 256, n));
    const l7 = Math.max(1, l2 >> 7), c2 = clip(tdiv(dx * dx - dy * dy, l7), -127, 127), s2 = clip(tdiv(2 * dx * dy, l7), -127, 127);
    // a rib leans the sheen
    Q.c2 = clip(c2 - ((s2 * rib) >> 9), -127, 127); Q.s2 = clip(s2 + ((c2 * rib) >> 9), -127, 127);
    const a0 = x0 >> 5, a1 = y0 >> 5, b0 = x1 >> 5, b1 = y1 >> 5, d0 = x2 >> 5, d1 = y2 >> 5, e0 = x3 >> 5, e1 = y3 >> 5;
    tri(s, a0, a1, b0, b1, d0, d1); tri(s, a0, a1, d0, d1, e0, e1);
  }
  if (!live) s.done[j] = 1;
}
function tick(s) {
  s.t++; s.pt++;
  if (s.slide && ++s.slide > SLIDE_T) s.slide = 0;
  if (s.phase === PLAN) { plan(s, s.pj++); if (s.pj === s.n) { s.phase = s.then; s.pt = 0; } }
  else if (s.phase === LAY) { if (s.pt > 50) { s.phase = BEAT; s.pt = 0; } }
  else if (s.phase === BEAT) { if (s.pt > 24) { s.phase = PULL; s.pt = 0; } }
  else if (s.phase === PULL) {
    let all = 1;
    for (let j = 0; j < s.n; j++) if (!s.done[j]) { all = 0; const w = s.pt - s.go[j]; if (w > 0) pull(s, j); else if (w > -4) blot(s, j, w + 3); }
    settle(s);
    if (all) {
      s.phase = REST; s.pt = 0;
      s.last = s.hurry || s.throws * s.n >= 5 || s.throws >= 3;
      if (s.last) { s.wiped = 0; s.next = (s.sheet + 1 + rnd(s, NS - 4)) % NS; }
    }
  } else {
    if (s.last && s.wiped < CN) wipe(s, Math.min(CN, tdiv(CN * s.pt, s.hurry ? 10 : WIPE_T)));
    if (s.pt > (s.hurry ? 10 : s.last ? 200 : 20)) { if (s.last) newSheet(s); else newThrow(s, LAY); }
  }
}
// a knob that changes how strings are laid: strings still lying are laid over again, and a pull under way is the sheet's last
function turned(s) {
  const n = clip((s.k2 + 128) >> 8, 1, 5), d = iabs(s.k1 - s.p1);
  if (n === s.n && d < 6) return;
  if (s.phase < PULL) {
    if (n !== s.n) { s.throws--; newThrow(s, s.phase === PLAN ? s.then : s.phase); }
    else if (s.phase !== PLAN) { s.p1 = s.k1; for (let j = 0; j < s.n; j++) gen(s, j, s.seed[j], 0); if (s.phase === BEAT) s.pt = 0; }
  } else if (n !== s.n || d > 24) { s.hurry = 1; if (s.phase === REST) { if (!s.last) { s.last = 1; s.wiped = 0; s.next = (s.sheet + 1 + rnd(s, NS - 4)) % NS; } } }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256); s.k2 = kn(kv[1], 256, 1280); s.k3 = kn(kv[2], -256, 256); s.k4 = kn(kv[3], -256, 256);
  if (!s.init) { s.rs = rnd32() | 1; s.init = 1; s.next = rnd(s, NS); s.kind = rnd(s, 4); newSheet(s); s.slide = 0; while (s.phase !== REST) tick(s); newThrow(s, LAY); while (s.phase !== PULL) tick(s); }
  turned(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}
const GX = new Int32Array(W), GY = new Int32Array(H), CORD = new Uint32Array(MS);
export function draw(display, params) {
  const s = params.st, OV = s.OV, OJ = s.OJ;
  OV.fill(0);
  // the strings, a LED and a half wide
  if (s.phase !== PLAN && s.phase !== REST) for (let j = 0; j < s.n; j++) if (!s.done[j]) {
    const o = j * MN, from = s.phase === LAY ? Math.max(0, s.cnt - tdiv(s.pt * s.cnt, 46)) : 0;
    CORD[j] = mix(mix(SHEETS[s.sheet][1 + s.dye[j] * 2], SHEETS[s.sheet][2 + s.dye[j] * 2], 128), 0xffffff, 150);
    for (let i = from; i < s.cnt - 1; i++) {
      let x = s.X[o + i], y = s.Y[o + i]; const dx = (s.X[o + i + 1] - x) >> 2, dy = (s.Y[o + i + 1] - y) >> 2;
      for (let q = 0; q < 4; q++, x += dx, y += dy) {
        const X = (x >> 2) - 128, Y = (y >> 2) - 128, ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
        if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue;
        const l = iy * W + ix;
        const put = (k, w) => { OV[k] = Math.min(255, OV[k] + ((w * 180) >> 16)); OJ[k] = j; };
        put(l, (256 - fx) * (256 - fy)); put(l + 1, fx * (256 - fy)); put(l + W, (256 - fx) * fy); put(l + W + 1, fx * fy);
      }
    }
  }
  const lamp = 9000 + (sn(s.t * 41) >> 1), CL = cs(lamp) >> 6, SL = sn(lamp) >> 6; // Q8
  // the lamp hangs over one part of the sheet and wanders
  const lx = 32 + ((22 * sn(s.t * 23 + 20000)) >> 14), ly = 64 + ((50 * sn(s.t * 17)) >> 14);
  for (let x = 0; x < W; x++) { const d = x - lx; GX[x] = 256 - ((d * d) >> 5); }
  for (let y = 0; y < H; y++) { const d = y - ly; GY[y] = 256 - ((d * d) >> 7); }
  // the finished sheet goes slowly at first
  let ox = 0, oy = 0;
  if (s.slide) {
    const e = s.slide * s.slide, d = (n) => tdiv(e * (n + 12), SLIDE_T * SLIDE_T);
    if (s.off < 2) oy = s.off ? -d(H) : d(H); else ox = s.off === 2 ? -d(W) : d(W);
  }
  const under = SHEETS[s.sheet][0];
  for (let y = 0; y < H; y++) {
    const gy = GY[y], sy = y - oy;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, sx = x - ox;
      let c, c2, s2, dim = 256, v = OV[p], sd = p > W ? OV[p - W - 1] : 0;
      if (s.slide && sx >= 0 && sx < W && sy >= 0 && sy < H) { const l = sy * W + sx; c = s.QX[l]; c2 = s.QC[l]; s2 = s.QS[l]; v = sd = 0; }
      else {
        c = s.PX[p]; c2 = s.PC[p]; s2 = s.PS[p];
        if (s.slide) dim = Math.min(256, 70 + Math.max(-sx, sx - W + 1, -sy, sy - H + 1) * 18); // its shadow
      }
      let sh = c === under || !(c2 | s2) ? 256 : ((190 + ((c2 * CL + s2 * SL) >> 8)) * ((GX[x] * gy) >> 8)) >> 8;
      sh = (sh * dim) >> 8;
      const gl = Math.max(0, sh - 256);
      let r = (((c >> 16) & 255) * sh >> 8) + gl, g = (((c >> 8) & 255) * sh >> 8) + gl, b = ((c & 255) * sh >> 8) + gl;
      if (sd) { const k = 256 - ((sd * 170) >> 8); r = r * k >> 8; g = g * k >> 8; b = b * k >> 8; }
      if (v) { const k = CORD[OJ[p]]; r += (((k >> 16) & 255) - r) * v >> 8; g += (((k >> 8) & 255) - g) * v >> 8; b += ((k & 255) - b) * v >> 8; }
      display.setPixel(x, y, Math.min(255, r), Math.min(255, g), Math.min(255, b));
    }
  }
}
