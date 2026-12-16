// ===== Patternflow pattern =====
// Title:   Cocoon
// Family:  cocoon
// Idea:    A silkworm swings its head in figure-eights and lays one unbroken thread round itself, so a loose net of floss thickens into a glossy shell and the worm inside fades to a shadow; a finished cocoon is lifted from its cell and a new worm starts in the empty one.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 533
// Round:   533
// ===============================
// @matrix 64x128
// @knobs Stroke=-1..1, Worms=0..4, Lamp=-1..1, Floss=-1..1
//
// Knob 1: Stroke. How the worm lays its thread. At -1 it swings straight back and forth in short zigzags, and the cocoon comes out slim with a lacy, open wall; at the opening, 0, it swings figure-eights and the cocoon has a waist; at 1 it throws wide round loops and the cocoon comes out plump and round.
// Knob 2: Worms. How many cells of the cardboard frame hold a worm: one big cocoon at 0, two, three at the opening, four, six at 4. Each cell keeps its own clock, so the frame shows cocoons at every stage at once.
// Knob 3: Lamp. Where the lamp stands. At -1 behind the frame: the cells glow, a thin shell lights up gold round the worm's shadow and a finished one goes amber with a bright rim; at the opening high on the left in front, and the cocoons are modelled like eggs; at 1 low on the right.
// Knob 4: Floss. How much loose floss each worm hangs before it spins. At -1 none, and the cocoon sits bare in its cell; at the opening a few slack lines to the walls and a fuzz round the shell; at 1 a thick cloud of it.
//
const W = 64, H = 128, MW = 32, MH = 64, MS = MW * MH, MAXC = 6, TETH = 8;

// every table is built in integers, so the device twin builds the same ones
const isqrt = (n) => {
  if (n <= 0) return 0;
  let x = n, y = (x + 1) >> 1;
  while (y < x) { x = y; y = (x + ((n / x) | 0)) >> 1; }
  return x;
};
// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
// the z of a unit sphere from r^2 (Q12 >> 2), Q8
const NZ = new Uint8Array(1025);
for (let i = 0; i <= 1024; i++) {
  const z = isqrt(((1024 - i) * 65025) >> 10);
  NZ[i] = z > 255 ? 255 : z;
}
// by thread density: how much the shell hides, how much lamp it lets through, how it glows lit from behind
const OPAC = new Uint8Array(256), TRANS = new Uint8Array(256), GLOW = new Uint8Array(256);
{
  let e40 = 65536, e30 = 65536, e120 = 65536;
  for (let d = 0; d < 256; d++) {
    OPAC[d] = 255 - ((e40 * 255 + 32768) >> 16);
    TRANS[d] = (e30 * 255 + 32768) >> 16;
    const gl = (((d * 620) / 255 | 0) * e120) >> 16;
    GLOW[d] = gl > 255 ? 255 : gl;
    e40 = (e40 * 63918) >>> 16;
    e30 = (e30 * 63387) >>> 16;
    e120 = (e120 * 64992) >>> 16;
  }
}
// the glint of a lit fibre, by n.l (Q8, 0..256): (n.l)^6
const SPEC = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const q2 = (i * i) >> 8, q4 = (q2 * q2) >> 8, q6 = (q4 * q2) >> 8;
  SPEC[i] = (q6 * 255) >> 8;
}

// a fixed hash, so the floss fibres are the same on the panel
let hs = 0x9e3779b9;
const hrnd = () => {
  hs ^= hs << 13; hs >>>= 0; hs ^= hs >>> 17; hs ^= hs << 5; hs >>>= 0;
  return hs;
};
// loose floss: short fibres at every angle, summed
const FIB = new Uint8Array(W * H);
for (let n = 0; n < 1400; n++) {
  let x = hrnd() % (W * 16), y = hrnd() % (H * 16);
  const a = hrnd() & 1023, len = 4 + (hrnd() % 9);
  const dx = sinq(a) >> 10, dy = cosq(a) >> 10;
  for (let i = 0; i < len * 2; i++) {
    x += dx >> 1; y += dy >> 1;
    const X = x >> 4, Y = y >> 4;
    if (X < 0 || X >= W || Y < 0 || Y >= H) break;
    const v = FIB[Y * W + X] + 26;
    FIB[Y * W + X] = v > 255 ? 255 : v;
  }
}
// the crinkle of a thick shell: smoothed noise on the map, kept as its slope across and down
const CRX = new Int8Array(MS), CRY = new Int8Array(MS);
{
  const A = new Int32Array(MS), B = new Int32Array(MS);
  let h = 0x2545f491;
  for (let i = 0; i < MS; i++) {
    h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
    A[i] = h >>> 24;
  }
  for (let p = 0; p < 2; p++) {
    for (let v = 0; v < MH; v++)
      for (let u = 0; u < MW; u++) {
        let sum = 0;
        for (let dv = -1; dv <= 1; dv++)
          for (let du = -1; du <= 1; du++) sum += A[((v + dv) & (MH - 1)) * MW + ((u + du) & (MW - 1))];
        B[v * MW + u] = (sum * 57) >> 9;
      }
    A.set(B);
  }
  for (let v = 0; v < MH; v++)
    for (let u = 0; u < MW; u++) {
      const ex = (A[v * MW + ((u - 1) & (MW - 1))] - A[v * MW + ((u + 1) & (MW - 1))]) * 4;
      const ey = (A[((v - 1) & (MH - 1)) * MW + u] - A[((v + 1) & (MH - 1)) * MW + u]) * 4;
      CRX[v * MW + u] = ex < -127 ? -127 : ex > 127 ? 127 : ex;
      CRY[v * MW + u] = ey < -127 ? -127 : ey > 127 ? 127 : ey;
    }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// silks: white, cream, gold, a pale green, a pale salmon
const SILKS = [
  [244, 240, 226], [250, 238, 206], [250, 206, 112], [226, 240, 184], [250, 218, 180], [246, 232, 200],
];
const LAYOUT = [1, 2, 3, 4, 6];
const CYCLE = 380; // strokes of a cell's life, for spreading the cells out at the start

function newState() {
  const s = {
    n: 0, cells: [], dens: new Uint8Array(MAXC * MS), fresh: new Uint8Array(MAXC * MS),
    gx: new Int16Array(MAXC * MS), gy: new Int16Array(MAXC * MS), bulk: false,
    gu: new Int16Array(W * H), gv: new Int16Array(W * H), gr: new Uint16Array(W * H), gz: new Uint8Array(W * H), lkey: -1,
    wa: new Uint8Array(W * H), ws: new Uint8Array(W * H), teth: new Uint8Array(W * H),
    oA: 0x2f1a3c00, oB: 0x71b3e000, oC: 0x1234abcd, first: true,
  };
  s.f32 = new Uint32Array(s.fresh.buffer);
  return s;
}

function newCell(s, c) {
  const C = s.cells[c];
  C.silk = rndi(SILKS.length);
  C.jit = 228 + rndi(40);
  C.tilt = rndi(97) - 48;
  C.stage = 0; C.timer = 0; C.strokes = 0; C.target = 180 + rndi(60);
  C.e = rndi(2) ? 1 : -1; C.alpha = rndi(1024); C.psi = 120 + rndi(60); C.turn = 14 + rndi(14);
  C.t = 0; C.slide = 0; C.fl = 0; C.nt = 0;
  for (let i = 0; i < TETH; i++) {
    C.ta[i] = rndi(1024); // where on the rim
    const side = rndi(4);
    if (side < 2) { C.tx[i] = side ? C.w * 16 - 8 : 8; C.ty[i] = 8 + rndi(C.h * 16 - 16); }
    else { C.ty[i] = side === 3 ? C.h * 16 - 8 : 8; C.tx[i] = 8 + rndi(C.w * 16 - 16); }
    C.ts[i] = 40 + rndi(90); // slack
    C.tp[i] = rndi(1024);
  }
  s.dens.fill(0, c * MS, (c + 1) * MS);
  s.fresh.fill(0, c * MS, (c + 1) * MS);
  s.gx.fill(0, c * MS, (c + 1) * MS);
  s.gy.fill(0, c * MS, (c + 1) * MS);
}

// the slope of the thread across the map at one cell, for the bump on the shell
function grad(s, c, iu, iv) {
  const D = s.dens, b = c * MS + iv * MW;
  s.gx[b + iu] = D[b + (iu > 0 ? iu - 1 : 0)] - D[b + (iu < MW - 1 ? iu + 1 : MW - 1)];
  s.gy[b + iu] = D[b - (iv > 0 ? MW : 0) + iu] - D[b + (iv < MH - 1 ? MW : 0) + iu];
}

function layout(s, n) {
  s.n = n;
  s.cells = [];
  const cols = n >= 4 ? 2 : 1, rows = n / cols;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const x0 = (((q * 64) / cols) | 0) + 2, x1 = ((((q + 1) * 64) / cols) | 0) - (q === cols - 1 ? 2 : 1);
      const y0 = (((r * 128) / rows) | 0) + 2, y1 = ((((r + 1) * 128) / rows) | 0) - (r === rows - 1 ? 2 : 1);
      s.cells.push({ x0, y0, w: x1 - x0, h: y1 - y0, A16: -1, dirty: 1, hz: -1, invB: new Int32Array(65), ta: new Int32Array(TETH), tx: new Int32Array(TETH), ty: new Int32Array(TETH), ts: new Int32Array(TETH), tp: new Int32Array(TETH) });
    }
  for (let c = 0; c < n; c++) newCell(s, c);
}

// the cell's cocoon this frame: centre, axis, half-length and half-width (Q4), the width along the axis
function shape(s, C) {
  const k1 = s.k1;
  const asp = 474 - ((k1 * 108) >> 8); // A/B in Q8: 2.27 slim at -1, 1.85 at 0, 1.43 round at 1
  // the pinch at the middle, Q8: past 51 the middle is narrower than the two ends' bulges, a peanut
  const waist = k1 < 0 ? 110 + ((k1 * 60) >> 8) : 110 - ((k1 * 90) >> 8);
  let th = C.w * 10 > C.h * 12 ? 256 : 0;
  th = (th + C.tilt + 1024) & 1023;
  const sa = sinq(th), ca = cosq(th);
  const ax = Math.abs(sa) >> 6, ay = Math.abs(ca) >> 6;
  const ex = isqrt(((asp * ax) >> 8) * ((asp * ax) >> 8) + ay * ay);
  const ey = isqrt(((asp * ay) >> 8) * ((asp * ay) >> 8) + ax * ax);
  const bx = ((C.w * 16 * 96) / ex) | 0, by = ((C.h * 16 * 96) / ey) | 0;
  let B16 = bx < by ? bx : by;
  B16 = (B16 * C.jit) >> 8;
  const A16 = (B16 * asp) >> 8;
  const cy = (C.y0 * 2 + C.h) * 8 - ((C.slide * (C.h + 8) * 16) >> 8);
  if (sa === C.sa && A16 === C.A16 && B16 === C.B16 && cy === C.cy && waist === C.waist) return;
  C.sa = sa; C.ca = ca; C.A16 = A16; C.B16 = B16; C.waist = waist;
  C.cx = (C.x0 * 2 + C.w) * 8;
  C.cy = cy;
  C.dirty = 1;
  C.invA = ((4096 * 256) / A16) | 0;
  for (let i = 0; i <= 64; i++) {
    const v = i * 128 - 4096;
    const g = 4096 - ((v * v) >> 12);
    const sc = 256 - ((waist * ((g * g) >> 12)) >> 12);
    C.invB[i] = ((4096 * 65536) / (B16 * sc)) | 0;
  }
}

// one step of thread at a point of the unit sphere (Q12), spread over four cells of the map
function deposit(s, c, px, py, pz, amt, fr) {
  const fu = px + 4096, fv = (py + 4096) << 1;
  const iu = fu >> 8, iv = fv >> 8;
  if (iu < 0 || iu >= MW - 1 || iv < 0 || iv >= MH - 1) return;
  const ax = fu & 255, ay = fv & 255;
  const i = c * MS + iv * MW + iu;
  const w00 = ((256 - ax) * (256 - ay)) >> 8, w10 = (ax * (256 - ay)) >> 8, w01 = ((256 - ax) * ay) >> 8, w11 = (ax * ay) >> 8;
  const D = s.dens;
  let d;
  d = D[i] + ((amt * w00) >> 8); D[i] = d > 255 ? 255 : d;
  d = D[i + 1] + ((amt * w10) >> 8); D[i + 1] = d > 255 ? 255 : d;
  d = D[i + MW] + ((amt * w01) >> 8); D[i + MW] = d > 255 ? 255 : d;
  d = D[i + MW + 1] + ((amt * w11) >> 8); D[i + MW + 1] = d > 255 ? 255 : d;
  if (!s.bulk) {
    const v1 = iv + 2 < MH ? iv + 2 : MH - 1, u1 = iu + 2 < MW ? iu + 2 : MW - 1;
    for (let v = iv > 0 ? iv - 1 : 0; v <= v1; v++) for (let u = iu > 0 ? iu - 1 : 0; u <= u1; u++) grad(s, c, u, v);
  }
  if (fr) {
    const F = s.fresh, g = pz > 0 ? 255 : 110;
    if (F[i] < ((g * w00) >> 8)) F[i] = (g * w00) >> 8;
    if (F[i + 1] < ((g * w10) >> 8)) F[i + 1] = (g * w10) >> 8;
    if (F[i + MW] < ((g * w01) >> 8)) F[i + MW] = (g * w01) >> 8;
    if (F[i + MW + 1] < ((g * w11) >> 8)) F[i + MW + 1] = (g * w11) >> 8;
  }
}

// the head's path: t from 0 to 1024 runs one stroke about a point of the wall
function strokePoint(s, C, t, out) {
  const k1 = s.k1;
  const sp = sinq(C.psi), cp = cosq(C.psi), sl = sinq(C.alpha), cl = cosq(C.alpha);
  const cx = (sp * cl) >> 14, cy = C.e * cp, cz = (sp * sl) >> 14;
  const e2x = (cp * cl) >> 14, e2y = -C.e * sp, e2z = (cp * sl) >> 14;
  const size = 1250 + ((k1 * 650) >> 8); // Q12
  // the second swing: none at -1 (a zigzag), twice per swing at 0 (an eight), once a quarter behind at 1 (a loop)
  const m = k1 < 0 ? 512 + ((k1 * 512) >> 8) : 512 - ((k1 * 256) >> 8);
  const ph = k1 > 0 ? k1 : 0;
  const a = (sinq(t) * size) >> 14;
  const b = (sinq(((t * m) >> 8) + ph) * ((size * 150) >> 8)) >> 14;
  out[0] = (cx >> 2) + ((-a * sl) >> 14) + ((b * e2x) >> 14);
  out[1] = (cy >> 2) + ((b * e2y) >> 14);
  out[2] = (cz >> 2) + ((a * cl) >> 14) + ((b * e2z) >> 14);
}

// the worm feels for the thinnest of three places near where it worked last
function nextStroke(s, c, C) {
  let best = 1 << 30, ba = 0, bp = 0;
  for (let k = 0; k < 3; k++) {
    const al = (C.alpha + 120 + rndi(160)) & 1023;
    let p = C.psi + rndi(121) - 60;
    if (p < 30) p = 30 + rndi(30);
    if (p > 330) p = 330 - rndi(40);
    const sp = sinq(p);
    const u = ((sp * cosq(al)) >> 16) + 4096, v = ((C.e * cosq(p)) >> 2) + 4096;
    const iu = u >> 8, iv = v >> 7;
    const d = s.dens[c * MS + (iv > 63 ? 63 : iv) * MW + (iu > 31 ? 31 : iu)];
    if (d < best) { best = d; ba = al; bp = p; }
  }
  C.alpha = ba;
  C.psi = bp;
  C.strokes++;
  if (--C.turn <= 0) { C.e = -C.e; C.turn = 14 + rndi(14); C.psi = 60 + rndi(200); }
}

const PT = [0, 0, 0];
function runStroke(s, c, C, from, to, fr) {
  for (let t = from - (from & 15) + 16; t <= to; t += 16) {
    strokePoint(s, C, t, PT);
    deposit(s, c, PT[0], PT[1], PT[2], 22, fr);
  }
}

function step(s, c, us) {
  const C = s.cells[c];
  if (C.stage === 0) {
    // the hammock: the worm swings wide and ties floss to the walls
    C.timer += us;
    C.fl = (C.timer * 256 / 6000000) | 0;
    if (C.fl > 256) C.fl = 256;
    C.nt = (C.timer / 700000) | 0;
    if (C.nt > TETH) C.nt = TETH;
    C.t = (C.t + ((us * 1024) / 600000 | 0)) & 1023;
    if (C.timer >= 6000000) { C.stage = 1; C.timer = 0; C.t = 0; }
  } else if (C.stage === 1) {
    const t1 = C.t + ((us * 1024) / 300000 | 0);
    runStroke(s, c, C, C.t, t1 < 1024 ? t1 : 1024, !s.first);
    C.t = t1;
    if (C.t >= 1024) {
      C.t = 0;
      nextStroke(s, c, C);
      if (C.strokes >= C.target) { C.stage = 2; C.timer = 0; C.rest = 14000000 + rndi(22) * 1000000; }
    }
  } else if (C.stage === 2) {
    C.timer += us;
    if (C.timer >= C.rest) { C.stage = 3; C.timer = 0; }
  } else {
    // lifted out of the cell
    C.timer += us;
    let sl = (C.timer * 256 / 2400000) | 0;
    if (sl > 256) sl = 256;
    C.slide = (sl * sl) >> 8; // slow off the floss, then away
    C.fl = 256 - sl;
    if (C.timer >= 2400000) newCell(s, c);
  }
}

function skipAhead(s, c, p) {
  const C = s.cells[c];
  if (p < 20) { C.stage = 0; C.timer = p * 300000; C.fl = (C.timer * 256 / 6000000) | 0; C.nt = (C.timer / 700000) | 0; return; }
  C.stage = 1; C.fl = 256; C.nt = TETH;
  let n = p - 20;
  if (n > C.target) n = C.target;
  s.bulk = true;
  for (let i = 0; i < n; i++) { runStroke(s, c, C, 0, 1024, false); nextStroke(s, c, C); }
  s.bulk = false;
  for (let v = 0; v < MH; v++) for (let u = 0; u < MW; u++) grad(s, c, u, v);
  if (C.strokes >= C.target) { C.stage = 2; C.rest = 14000000 + rndi(22) * 1000000; C.timer = rndi(C.rest >> 12) << 12; }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  s.k1 = cl(kv[0]); s.k3 = cl(kv[2]); s.k4 = cl(kv[3]);
  let li = Math.floor(kv[1] + 0.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  if (LAYOUT[li] !== s.n) {
    layout(s, LAYOUT[li]);
    for (let c = 0; c < s.n; c++) shape(s, s.cells[c]);
    const r = rndi(CYCLE);
    for (let c = 0; c < s.n; c++) skipAhead(s, c, (r + ((c * CYCLE) / s.n | 0)) % CYCLE);
  }
  const us = Math.round(dt * 1e6);
  s.oA = (s.oA + Math.imul(us, 105)) >>> 0;
  s.oB = (s.oB + Math.imul(us, 64)) >>> 0;
  s.oC = (s.oC + Math.imul(us, 157)) >>> 0;
  for (let c = 0; c < s.n; c++) shape(s, s.cells[c]);
  for (let c = 0; c < s.n; c++) step(s, c, us);
  // wet thread dries; most of the map is dry, so it is read a word at a time
  const f = s.fresh, f32 = s.f32;
  for (let i = 0; i < (s.n * MS) >> 2; i++)
    if (f32[i])
      for (let k = i << 2; k < (i << 2) + 4; k++) if (f[k]) f[k] = f[k] > 9 ? f[k] - 9 : 0;
  s.first = false;
}

// screen position (Q4) of a point in cocoon units (Q12)
function toScreen(C, u, v, out) {
  const bu = (u * C.B16) >> 12, av = (v * C.A16) >> 12;
  out[0] = C.cx + ((bu * C.ca + av * C.sa) >> 14);
  out[1] = C.cy + ((-bu * C.sa + av * C.ca) >> 14);
}

const SP = [0, 0];
// the worm's girth along its body, tail to head (Q8): a thin tail, the swollen chest, a small head
const GIRTH = new Int32Array(17);
for (let i = 0; i <= 16; i++) GIRTH[i] = i < 3 ? 120 + i * 44 : i < 11 ? 236 : i < 15 ? 230 + (i - 10) * 12 : 150;
// the ridges of the segments, Q8
const RING = new Int32Array(17);
for (let i = 0; i <= 16; i++) RING[i] = 200 + ((55 * cosq(i * 384)) >> 14);

function stampWorm(s, C) {
  strokePoint(s, C, C.t, PT);
  let hu = (PT[0] * 13) >> 4, hv = (PT[1] * 13) >> 4;
  if (C.stage === 0) { hu = (hu * 9) >> 3; hv = (hv * 9) >> 3; }
  const tv = -C.e * 2500;
  const cu = hu > 0 ? -1900 : 1900;
  const shrink = 256 - (((C.strokes * 70) / C.target) | 0);
  const R = (C.B16 * 84 * shrink) >> 16;
  for (let i = 0; i <= 16; i++) {
    const f = i * 16, g = 256 - f;
    const u = (2 * f * g * cu + f * f * hu) >> 16;
    const v = (g * g * tv + f * f * hv) >> 16;
    toScreen(C, u, v, SP);
    const sx = SP[0], sy = SP[1];
    const r = (R * GIRTH[i]) >> 8;
    const rl = (r >> 4) + 1;
    const X0 = sx >> 4, Y0 = sy >> 4;
    const head = i >= 15;
    const r2 = r * r;
    if (!r2) continue;
    const inv = (16711680 / r2) | 0; // 255 / r2 in Q16
    const ya = Y0 - rl < C.y0 ? C.y0 : Y0 - rl, yb = Y0 + rl >= C.y0 + C.h ? C.y0 + C.h - 1 : Y0 + rl;
    const xa = X0 - rl < C.x0 ? C.x0 : X0 - rl, xb = X0 + rl >= C.x0 + C.w ? C.x0 + C.w - 1 : X0 + rl;
    for (let y = ya; y <= yb; y++) {
      const dy = y * 16 + 8 - sy;
      for (let x = xa; x <= xb; x++) {
        const dx = x * 16 + 8 - sx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const p = 255 - ((d2 * inv) >> 16);
        const j = y * W + x;
        const a = p * 3 > 255 ? 255 : p * 3;
        if (a > s.wa[j]) s.wa[j] = a;
        const sh = head ? 40 + (p >> 3) : 70 + ((p * RING[i]) >> 9) + (p >> 3);
        if (head || sh > s.ws[j]) s.ws[j] = sh;
      }
    }
  }
}

// the floss lines tying the cocoon to the walls, a little slack and swaying
function stampTethers(s, C) {
  for (let i = 0; i < C.nt; i++) {
    const a = C.ta[i];
    toScreen(C, cosq(a) >> 2, sinq(a) >> 2, SP);
    const sx = SP[0], sy = SP[1];
    const ex = C.x0 * 16 + C.tx[i], ey = C.y0 * 16 + C.ty[i];
    const dx = ex - sx, dy = ey - sy;
    const len = (Math.abs(dx) > Math.abs(dy) ? Math.abs(dx) : Math.abs(dy)) >> 4; // a step an LED
    if (len < 2) continue;
    const fs = (16777216 / len) | 0; // 256 / len in Q16
    const sag = C.ts[i] + ((sinq((s.oC >>> 22) + C.tp[i]) * 24) >> 14);
    for (let k = 1; k < len; k++) {
      const f = (k * fs) >> 16;
      const x = sx + ((dx * f) >> 8), y = sy + ((dy * f) >> 8) + ((sag * f * (256 - f)) >> 14);
      const X = (x - 8) >> 4, Y = (y - 8) >> 4;
      if (X < C.x0 || X >= C.x0 + C.w - 1 || Y < C.y0 || Y >= C.y0 + C.h - 1) continue;
      const fx = (x - 8) & 15, fy = (y - 8) & 15;
      const j = Y * W + X;
      const T = s.teth;
      let v;
      v = T[j] + (((16 - fx) * (16 - fy) * 3) >> 2); T[j] = v > 255 ? 255 : v;
      v = T[j + 1] + ((fx * (16 - fy) * 3) >> 2); T[j + 1] = v > 255 ? 255 : v;
      v = T[j + W] + (((16 - fx) * fy * 3) >> 2); T[j + W] = v > 255 ? 255 : v;
      v = T[j + W + 1] + ((fx * fy * 3) >> 2); T[j + W + 1] = v > 255 ? 255 : v;
    }
  }
}

// where each LED of a cell sits on its cocoon (Q12), kept until the outline changes
function mapCell(s, C) {
  C.dirty = 0;
  C.hz = -1;
  for (let y = C.y0; y < C.y0 + C.h; y++)
    for (let x = C.x0; x < C.x0 + C.w; x++) {
      const dx = x * 16 + 8 - C.cx, dy = y * 16 + 8 - C.cy;
      const along = (dx * C.sa + dy * C.ca) >> 14, across = (dx * C.ca - dy * C.sa) >> 14;
      const v = (along * C.invA) >> 8;
      let vi = (v + 4096) >> 7;
      vi = vi < 0 ? 0 : vi > 64 ? 64 : vi;
      const u = (across * C.invB[vi]) >> 8;
      const uc = u < -16384 ? -16384 : u > 16384 ? 16384 : u;
      const vc = v < -16384 ? -16384 : v > 16384 ? 16384 : v;
      s.gu[y * W + x] = uc;
      s.gv[y * W + x] = vc;
      const r2 = ((uc >> 2) * (uc >> 2) + (vc >> 2) * (vc >> 2)) >> 8; // Q12
      s.gr[y * W + x] = r2 > 65535 ? 65535 : r2;
    }
}

// the halo of loose fibres round the shell, kept until the outline or the floss changes
// with, per row, the span of LEDs where the shell or the halo can show
const SPA = new Uint8Array(MAXC * H), SPB = new Uint8Array(MAXC * H);
function haloCell(s, c, C, hk) {
  C.hz = hk;
  for (let y = C.y0; y < C.y0 + C.h; y++) {
    let a = C.x0 + C.w, b = C.x0 + C.w;
    for (let x = C.x0; x < C.x0 + C.w; x++) {
      const j = y * W + x, r2 = s.gr[j];
      let z = 0;
      if (r2 < 4096 * 3) {
        const hq = r2 < 4096 ? 4096 : r2;
        let h = 8192 - (((hq - 4096) * hk) >> 8);
        h = h < 0 ? 0 : h > 8192 ? 8192 : h;
        z = (FIB[j] * (h >> 5)) >> 8;
      }
      s.gz[j] = z;
      if (z || r2 < 4096) {
        if (a === C.x0 + C.w) a = x;
        b = x + 1;
      }
    }
    SPA[c * H + y] = a;
    SPB[c * H + y] = b;
  }
}

// light that depends only on the lamp, by n.l and by the sphere's z
const LA = new Int32Array(513), LB = new Int32Array(256), SK = new Int32Array(257);
const GLR = new Int32Array(256), GLG = new Int32Array(256), GLB = new Int32Array(256);

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const s = params.st;
  // the lamp: behind the frame at -1, high in front and to the left at 0, low on the right at 1
  const ang = ((s.k3 * 300) >> 8) + 70 + ((sinq(s.oA >>> 22) * 30) >> 14);
  const lz = sinq(ang) >> 6, lat = cosq(ang) >> 6; // Q8
  const az = 600 + ((sinq(s.oB >>> 22) * 170) >> 14);
  const lx = (lat * cosq(az)) >> 14, ly = (lat * sinq(az)) >> 14;
  const front = lz > 0 ? lz : 0, back = lz < 0 ? -lz : 0;
  const key = 256 - ((back * 200) >> 8);
  const gx = 32 + ((sinq(s.oB >>> 22) * 14) >> 14), gy = 52 + ((sinq((s.oA >>> 22) + 300) * 24) >> 14);
  const fk = s.k4 + 256; // floss, 0..512
  const fo = fk > 256 ? ((fk - 256) * (fk - 256)) >> 4 : 0; // past the middle the halo spreads out fast
  const hk = ((8192 * 256) / (1024 + fk * 6 + fo)) | 0; // how fast the halo thins

  s.wa.fill(0);
  s.ws.fill(0);
  s.teth.fill(0);
  for (let c = 0; c < s.n; c++) {
    const C = s.cells[c];
    if (C.stage <= 1) stampWorm(s, C);
    if (C.stage !== 3) stampTethers(s, C);
  }

  const wallLit = 26 + ((front * 90) >> 8) + ((Math.abs(lat) * 40) >> 8) - ((back * 22) >> 8);
  const wr = (wallLit * 132) >> 8, wg = (wallLit * 104) >> 8, wb = (wallLit * 74) >> 8;
  for (let c = 0; c < s.n; c++) {
    const C = s.cells[c];
    if (C.dirty) mapCell(s, C);
    if (C.hz !== hk) haloCell(s, c, C, hk);
  }
  if (key !== s.lkey) {
    s.lkey = key;
    for (let n = 0; n <= 512; n++) {
      const wrap = n >> 1;
      LA[n] = 30 + ((((wrap * wrap) >> 8) * 210 * key) >> 16);
    }
    for (let z = 0; z < 256; z++) {
      const rim = 255 - z;
      LB[z] = (((rim * rim) >> 8) * 70 * key) >> 16;
    }
    for (let n = 0; n <= 256; n++) SK[n] = SPEC[n] * key;
  }
  if (back)
    for (let q = 0; q < 256; q++) {
      const fall = 255 - q;
      GLR[q] = 6 + ((back * (70 + ((fall * 170) >> 8))) >> 8);
      GLG[q] = 5 + ((back * (46 + ((fall * 118) >> 8))) >> 8);
      GLB[q] = 4 + ((back * (22 + ((fall * 56) >> 8))) >> 8);
    }
  const D = s.dens, GU = s.gu, GV = s.gv, GR = s.gr, GZ = s.gz, T = s.teth;
  for (let y = 0; y < H; y++) {
    let x = 0;
    for (let c = 0; c < s.n; c++) {
      const C = s.cells[c];
      if (y < C.y0 || y >= C.y0 + C.h) continue;
      // the cardboard between the cells
      for (; x < C.x0; x++) display.setPixel(x, y, wr, wg, wb);
      const silk = SILKS[C.silk];
      const lu = (lx * C.ca - ly * C.sa) >> 14, lv = (lx * C.sa + ly * C.ca) >> 14;
      // the fine, even inner layers the worm spins in its last third, none for the lacy zigzag
      const late = C.strokes * 3 - C.target * 2;
      const inner = late > 0 ? ((late * (64 + ((s.k1 * 64) >> 8))) / C.target) | 0 : 0;
      const xe = C.x0 + C.w;
      const cu = (C.target + c * 11) & (MW - 1), cv = (C.target * 5 + c * 23) & (MH - 1);
      const shade = (x) => {
          const j = y * W + x;
          // behind the cells: a dark room, left unwritten, or the lamp's glow when it stands behind the frame
          let r = 0, g = 0, b = 0;
          if (back) {
            const ddx = x - gx, ddy = y - gy;
            let q = (ddx * ddx + ddy * ddy) >> 4;
            q = q > 255 ? 255 : q;
            r = GLR[q]; g = GLG[q]; b = GLB[q];
          }
          const t = T[j], z = GZ[j], r2 = GR[j];
          if (!(t | z) && r2 >= 4096) {
            if (back) display.setPixel(x, y, r, g, b);
            return;
          }
          // floss: tethers and the halo of loose fibres round the shell
          let fl = (t * C.fl) >> 8;
          if (z) fl += (z * C.fl) >> 8;
          fl = (fl * fk) >> 8;
          if (fl) {
            fl = fl > 255 ? 255 : fl;
            const fv = (fl * (60 + ((key * 110) >> 8) + ((back * 150) >> 8))) >> 8;
            r += (silk[0] * fv) >> 8; g += (silk[1] * fv) >> 8; b += (silk[2] * fv) >> 8;
          }
          if (r2 < 4096) {
            const u = GU[j], v = GV[j];
            const iu = (u + 4096) >> 8, iv = (v + 4096) >> 7;
            const k = c * MS + iv * MW + iu;
            const d0 = D[k] + inner, d = d0 > 255 ? 255 : d0;
            const nz = NZ[r2 >> 2];
            let ndl = ((u >> 4) * lu + (v >> 4) * lv + nz * lz) >> 8;
            // the thread's own ridges, and the crinkle that grows as the shell thickens
            const kc = (((iv + cv) & (MH - 1)) << 5) | ((iu + cu) & (MW - 1));
            ndl += (((s.gx[k] + ((CRX[kc] * d) >> 8)) * lu + (s.gy[k] + ((CRY[kc] * d) >> 8)) * lv) * 3) >> 11;
            ndl = ndl < -256 ? -256 : ndl > 256 ? 256 : ndl;
            const rim = 255 - nz;
            const lit = LA[ndl + 256] + LB[nz];
            const al = OPAC[d];
            // under the shell: the worm, or the hollow
            let ur = (r * 150) >> 8, ug = (g * 150) >> 8, ub = (b * 150) >> 8;
            const wa = s.wa[j];
            if (wa) {
              const ws = s.ws[j];
              const wl = (ws * (40 + ((key * 170) >> 8))) >> 8;
              const wr2 = (wl * 236) >> 8, wg2 = (wl * 228) >> 8, wb2 = (wl * 210) >> 8;
              ur += ((wr2 - ur) * wa) >> 8; ug += ((wg2 - ug) * wa) >> 8; ub += ((wb2 - ub) * wa) >> 8;
            }
            const sr = (silk[0] * lit) >> 8, sg = (silk[1] * lit) >> 8, sb = (silk[2] * lit) >> 8;
            r = ur + (((sr - ur) * al) >> 8);
            g = ug + (((sg - ug) * al) >> 8);
            b = ub + (((sb - ub) * al) >> 8);
            if (back) {
              const tr = (TRANS[d] * (255 - wa)) >> 8;
              const gl = GLOW[d] + ((GLOW[d] * rim) >> 9);
              r += (back * ((250 * tr + silk[0] * gl) >> 8)) >> 8;
              g += (back * ((196 * tr + silk[1] * gl) >> 8)) >> 8;
              b += (back * ((130 * tr + silk[2] * gl) >> 8)) >> 8;
            }
            const sp = (SK[ndl > 0 ? ndl : 0] * al) >> 16;
            const fr = s.fresh[k];
            const gv = ((fr * (70 + (ndl > 0 ? ndl >> 1 : 0))) >> 8) + (sp >> 2);
            if (gv) { r += gv; g += gv; b += (gv * 225) >> 8; }
          }
          display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      };
      if (back) {
        for (; x < xe; x++) shade(x);
      } else {
        // the lamp in front: outside the span only a floss line can light an LED
        const sa = SPA[c * H + y], sb = SPB[c * H + y];
        for (; x < sa; x++) if (T[y * W + x]) shade(x);
        for (; x < sb; x++) shade(x);
        for (; x < xe; x++) if (T[y * W + x]) shade(x);
      }
    }
    for (; x < W; x++) display.setPixel(x, y, wr, wg, wb);
  }
}
