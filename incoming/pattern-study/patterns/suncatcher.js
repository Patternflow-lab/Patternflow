// ===== Patternflow pattern =====
// Title:   Suncatcher
// Family:  suncatcher
// Idea:    Cut-glass crystals turning on one thread in a stripe of sun throw small rainbows round their shadows, and as the thread twists and untwists each rainbow slides in toward its crystal, slows, stops where its facets bend the light least and slides back out the way it came, while the crystal keeps turning, until the facet turns past the sun and the rainbow is eaten from its violet end.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 547; a prism's deviation, which falls to a minimum and rises again as the prism turns (Newton, Opticks, 1704), and total internal reflection at the exit face, which takes the short wavelengths first
// Round:   547
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Crystals=0..4, Twist=-1..1, Throw=-1..1
//
// Knob 1: Cut. How the crystals are cut. At -1 they are faceted balls whose many small facets throw a ring of small spots that flick on and off as the crystals turn, white in the middle with a red and a blue edge; at the opening an octagon pendant throws a dozen and a half short rainbows all round its shadow; at 1 a squat prism throws ten or so longer rainbows out to its two sides, and each lives a long time.
// Knob 2: Crystals. How many crystals hang on the thread: one, two, three at the opening, four, five.
// Knob 3: Twist. How the thread turns them. At -1 a short stiff thread holds them high and nearly still and the rainbows tremble in place; at the opening the thread twists them a third of a turn or so one way and back over half a minute; at 1 a long loose thread lets them hang low and spin round and round for minutes before it winds up and turns them back.
// Knob 4: Throw. How far the wall is from the crystals. At -1 the wall is close and the spots sit tight round each shadow, too short to split into colours; at 1 it is three times as far and the rainbows reach across the wall, long and pale.
//
// The picture. A dim plaster wall with a stripe of low sun down it, dappled by
// the leaves of a tree outside the window. A thread hangs in the stripe with
// one to five crystals on it, each a shadow with a moving glint of light
// focused through it. Round each shadow lie the
// rainbows its facets throw: a facet is a small prism, and a prism bends
// light least when the light crosses it symmetrically, more on either side of
// that. So as a crystal turns, a rainbow comes in from far out, long and
// faint, slides toward the shadow, stops and goes back out, though the crystal
// never changed its way of turning. Red bends least and lies nearest the
// shadow. On one side of a facet's turn the light at last meets the exit face
// too steeply to leave, violet first, so the rainbow is eaten from its violet
// end; on the other side the light grazes the entry face and the rainbow fades.
// A rainbow is the facet's own patch of light smeared by the colours, so a
// short one is white in the middle with a red and a violet edge and a long one
// is all colour.
//
// The motion. The crystals hang one below another on the thread, each joined
// to the next by a length of it, so they twist as a chain: now together, now
// against each other, the lowest the most. Small drafts keep them turning, the
// thread's rest twist creeps, and every minute or two a gust spins them all
// and swings the thread so the shadows sway. Outside, twigs turn in the wind
// twenty times a second somewhere in the tree, so the dapple on the wall keeps
// opening and closing, and when a crystal passes into leaf shade its rainbows
// dim. The stripe itself creeps a few LEDs either way over minutes.
//
// The device twin, suncatcher.h, draws the same frames: every number below is
// an integer, every table is built from integers at load, the clock counts
// microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the thread runs 60 ticks a second
const WARM = 3600; // a minute run before the first frame
const NC = 5, NS = 40; // crystals, facets each
const SUN = [104, 90, 62]; // the stripe of sun added to the wall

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
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// tan and sec of 0..256 (a quarter turn) in Q8, capped
const TANQ = new Int32Array(258), SECQ = new Int32Array(258);
for (let i = 0; i < 258; i++) {
  const c = i >= 256 ? 64 : Math.max(64, cosq(i));
  TANQ[i] = Math.min(1 << 20, idiv(sinq(Math.min(i, 256)) * 256, c));
  SECQ[i] = Math.min(1 << 20, idiv(16384 * 256, c));
}
// a Q8 angle (262144 a turn) to tan and sec, Q8, between table steps
function tanA(d) {
  const i = d >> 8, f = d & 255;
  return TANQ[i] + (((TANQ[i + 1] - TANQ[i]) * f) >> 8);
}
function secA(d) {
  const i = d >> 8, f = d & 255;
  return SECQ[i] + (((SECQ[i + 1] - SECQ[i]) * f) >> 8);
}

// the spectrum, red (0) to violet (256): each channel's density, then its running sum in Q12
const CR = new Int32Array(257), CG = new Int32Array(257), CB = new Int32Array(257);
{
  const dr = [], dg = [], db = [];
  let sr = 0, sg = 0, sb = 0;
  for (let l = 0; l < 256; l++) {
    let r = l < 80 ? 255 : l < 120 ? idiv((120 - l) * 255, 40) : l < 200 ? 0 : idiv((l - 200) * 90, 56);
    let g = l < 30 ? 0 : l < 90 ? idiv((l - 30) * 255, 60) : l < 150 ? 255 : l < 190 ? idiv((190 - l) * 255, 40) : 0;
    let b = l < 130 ? 0 : l < 170 ? idiv((l - 130) * 255, 40) : l < 230 ? 255 : 255 - idiv((l - 230) * 85, 26);
    const e = l < 30 ? 128 + idiv(l * 128, 30) : l < 200 ? 256 : 256 - idiv((l - 200) * 140, 56);
    r = (r * e) >> 8; g = (g * e) >> 8; b = (b * e) >> 8;
    dr.push(r); dg.push(g); db.push(b);
    sr += r; sg += g; sb += b;
  }
  let ar = 0, ag = 0, ab = 0;
  for (let l = 0; l <= 256; l++) {
    CR[l] = idiv(ar * 4096, sr); CG[l] = idiv(ag * 3850, sg); CB[l] = idiv(ab * 3520, sb);
    if (l < 256) { ar += dr[l]; ag += dg[l]; ab += db[l]; }
  }
}

// the wall's distance by Throw, Q8 LEDs: 16 at -1, 28 at 0, 48 at 1
const DIST = new Int32Array(513);
{
  let v = 4096 * 256;
  for (let i = 0; i <= 512; i++) { DIST[i] = v >> 8; v = Math.floor((v * 65677) / 65536); }
}
// the stiffness of each length of thread by Twist, Q24 turns a tick squared a turn: the chain's
// slowest twist takes 8 s at -1, 28 s at the opening and 70 s at 1
const STIFF = new Int32Array(513);
{
  let v = 34800 * 4096;
  for (let i = 0; i <= 512; i++) { STIFF[i] = v >> 12; v = Math.floor((v * 64882) / 65536); }
}
const LGW = 16, LGH = 32, LCELL = 1280; // the leaves' lattice, wrapping, and its cell, Q8 LEDs
// smoothstep across a leaf cell, by the distance into it (Q8 LEDs), Q8 out
const SMOOTHC = new Int32Array(LCELL);
for (let r = 0; r < LCELL; r++) {
  const i = idiv(r * 256, LCELL);
  SMOOTHC[r] = (i * i * (768 - 2 * i)) >> 16;
}
const fdiv = (u) => idiv(u, LCELL) - (u < 0 && u % LCELL ? 1 : 0); // the cell a point is in
const LPX = LGW * LCELL * 256, LPY = LGH * LCELL * 256; // the lattice's period, Q16 LEDs
// sqrt(1 - u^2) for u 0..256, Q8, by integer square root
const ROUND = new Int32Array(257);
for (let u = 0; u <= 256; u++) {
  const n = 65536 - u * u;
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  ROUND[u] = r;
}

function newState() {
  return {
    init: 0, acc: 0, tick: 0, lsx: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    th: new Int32Array(NC), om: new Int32Array(NC), // each crystal's turn, Q24 turns, and its speed a tick
    fd: new Int32Array(NC), // the eddies on each
    anchor: 0, anchorV: 0, // the thread's rest twist at the top, Q24
    sw: 0, sv: 0, // the thread's swing at its foot and its speed a tick, Q16 LEDs
    puffT: 0, gustT: 0,
    // each facet: where in the turn it bends least, its direction on the wall, its cut
    fTh: new Int32Array(NC * NS), fPsi: new Int32Array(NC * NS), fSide: new Int32Array(NC * NS),
    fJit: new Int32Array(NC * NS), fTau: new Int32Array(NC * NS), fD: new Int32Array(NC * NS),
    fW: new Int32Array(NC * NS), fL: new Int32Array(NC * NS), fB: new Int32Array(NC * NS),
    sa: 0, sb: 0, sc: 0, // the stripe's three slow sways, Q24 turns
    LV: new Uint8Array(LGW * LGH), LT: new Uint8Array(LGW * LGH), // the leaves outside: how thick they are over each cell, and where each is going
    lx: 0, ly: 0, lvx: 0, lvy: 0, // where the leaves have drifted, Q16 LEDs, and how fast
    lp: 0, la: 0, // the branches' sway, Q24 turns, and how far, Q8 LEDs
    WALL: new Uint8Array(NPX * 3), LM: new Uint8Array(NPX), FB: new Uint8Array(NPX * 3),
    SH: new Int32Array(W), // the leaves' shade along one row
  };
}

// the plaster wall, drawn once: warm, a shade lighter toward the top, a slow unevenness
function background(s) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const un = (sinq(x * 9 + y * 4) >> 12) + (sinq(y * 7 - x * 3 + 300) >> 12);
    s.WALL[q] = 30 + un - (y >> 5);
    s.WALL[q + 1] = 25 + un - (y >> 5);
    s.WALL[q + 2] = 20 + (un >> 1) - (y >> 6);
  }
}

// how far the stripe of sun has crept, Q8 LEDs: three slow sways, 263 s, 619 s and 1499 s, so it
// never lies the same way twice in a sitting
function creep(s) {
  return (sinq(s.sa >> 14) * 4 + sinq(s.sb >> 14) * 3 + sinq(s.sc >> 14) * 4) >> 6;
}

// the leaves' lattice at a point: smoothstep between the four cells round it
function leaf1(s, u, v) {
  const cx = fdiv(u), cy = fdiv(v);
  const fx = SMOOTHC[u - cx * LCELL], fy = SMOOTHC[v - cy * LCELL];
  const i0 = cx & (LGW - 1), i1 = (cx + 1) & (LGW - 1), j0 = (cy & (LGH - 1)) * LGW, j1 = ((cy + 1) & (LGH - 1)) * LGW;
  const a = s.LV[j0 + i0] + (((s.LV[j0 + i1] - s.LV[j0 + i0]) * fx) >> 8);
  const b = s.LV[j1 + i0] + (((s.LV[j1 + i1] - s.LV[j1 + i0]) * fx) >> 8);
  return a + (((b - a) * fy) >> 8);
}
// the leaves' shade at a point (Q8 LEDs), 0 in full sun .. 224 deep in the leaves: two samples
// of the lattice half a cell apart, so the gaps come out round rather than square
function leaf(s, x, y) {
  const u = x + (s.lx >> 8) + s.lsx, v = y + (s.ly >> 8);
  const val = (leaf1(s, u, v) + leaf1(s, u + 640, v + 640 + 9 * LCELL)) >> 1;
  return clamp((val - 130) * 4, 0, 224);
}

// the same shade along row y from xa to xb, into SH: each sample steps a cell at a time
// instead of dividing at every LED
function leafRow(s, y, xa, xb) {
  const SH = s.SH, LV = s.LV;
  for (let x = xa; x < xb; x++) SH[x] = 0;
  for (let k = 0; k < 2; k++) {
    const v = y * 256 + 128 + (s.ly >> 8) + (k ? 640 + 9 * LCELL : 0);
    const cy = fdiv(v), fy = SMOOTHC[v - cy * LCELL];
    const j0 = (cy & (LGH - 1)) * LGW, j1 = ((cy + 1) & (LGH - 1)) * LGW;
    const u = xa * 256 + 128 + (s.lx >> 8) + s.lsx + (k ? 640 : 0);
    let cx = fdiv(u), r = u - cx * LCELL;
    for (let x = xa; x < xb; x++) {
      const fx = SMOOTHC[r], i0 = cx & (LGW - 1), i1 = (cx + 1) & (LGW - 1);
      const a = LV[j0 + i0] + (((LV[j0 + i1] - LV[j0 + i0]) * fx) >> 8);
      const b = LV[j1 + i0] + (((LV[j1 + i1] - LV[j1 + i0]) * fx) >> 8);
      SH[x] += a + (((b - a) * fy) >> 8);
      r += 256;
      if (r >= LCELL) { r -= LCELL; cx++; }
    }
  }
  for (let x = xa; x < xb; x++) SH[x] = clamp(((SH[x] >> 1) - 130) * 4, 0, 224);
}

// the stripe of sun: the wall plus the sun, and LM, how much sun falls on each LED
function sunlight(s, FB, xs) {
  FB.set(s.WALL);
  s.LM.fill(0);
  s.lsx = (s.la * sinq(s.lp >> 14)) >> 14;
  for (let y = 0; y < H; y++) {
    const xc = xs + y * 24;
    const xa = clamp((xc - 12 * 256) >> 8, 0, W), xb = clamp(((xc + 12 * 256) >> 8) + 1, 0, W);
    if (xa >= xb) continue;
    leafRow(s, y, xa, xb);
    for (let x = xa; x < xb; x++) {
      const q = y * W + x;
      const d = Math.abs(x * 256 + 128 - xc);
      let L = clamp(idiv((12 * 256 - d) * 256, 3 * 256), 0, 255);
      L = (L * (256 - s.SH[x])) >> 8;
      s.LM[q] = L;
      FB[q * 3] += (SUN[0] * L) >> 8;
      FB[q * 3 + 1] += (SUN[1] * L) >> 8;
      FB[q * 3 + 2] += (SUN[2] * L) >> 8;
    }
  }
}

// a puff of air turns every crystal the same way, the lower ones more
function puff(s, m) {
  const dir = rndi(2) ? 1 : -1;
  for (let c = 0; c < NC; c++) {
    s.om[c] += dir * ((m * (6 + c)) >> 3);
    s.om[c] += rndi((m >> 1) + 1) - (m >> 2);
  }
}

function tick(s) {
  s.tick++;
  s.sa = (s.sa + 1063) & 16777215;
  s.sb = (s.sb + 452) & 16777215;
  s.sc = (s.sc + 187) & 16777215;
  // the leaves drift on the wind and the branches sway
  s.lvx += rndi(9) - 4; s.lvx -= s.lvx >> 9;
  s.lvy += rndi(9) - 4; s.lvy -= s.lvy >> 9;
  s.lx += 60 + s.lvx; s.ly += -40 + s.lvy;
  if (s.lx >= LPX) s.lx -= LPX; if (s.lx < 0) s.lx += LPX;
  if (s.ly >= LPY) s.ly -= LPY; if (s.ly < 0) s.ly += LPY;
  s.lp = (s.lp + 9100 + (s.la << 3)) & 16777215;
  s.la -= s.la >> 8;
  // a twig of four leaves turns together, twenty times a second
  if (s.tick % 3 === 0) {
    const li = rndi(LGW * LGH), lv = rndi(256);
    s.LT[li] = lv;
    s.LT[(li + 1) & (LGW * LGH - 1)] = lv;
    s.LT[(li + LGW) & (LGW * LGH - 1)] = lv;
    s.LT[(li + LGW + 1) & (LGW * LGH - 1)] = lv;
  }
  for (let i = 0; i < LGW * LGH; i++) s.LV[i] += clamp(s.LT[i] - s.LV[i], -2, 2);
  const u = s.k3 + 256;
  const kq = STIFF[u];
  if (s.tick >= s.puffT) {
    const P = 5000 + ((u * u) >> 3);
    puff(s, P + rndi(P));
    s.puffT = s.tick + 180 + rndi(360);
  }
  // a gust: a hard puff that also swings the thread
  if (s.tick >= s.gustT) {
    const P = 15000 + ((u * u) >> 2);
    puff(s, P + rndi(P));
    const sd = rndi(2) ? 1 : -1;
    s.sv += sd * (2000 + rndi(4000));
    s.la += 300 + rndi(300);
    s.gustT = s.tick + 3600 + rndi(5400);
  }
  for (let c = 0; c < NC; c++) {
    s.fd[c] += rndi(13) - 6;
    s.fd[c] -= s.fd[c] >> 7;
  }
  // the rest twist wanders: the thread winds and unwinds a turn or so over minutes
  s.anchorV += rndi(355) - 177;
  s.anchorV -= s.anchorV >> 10;
  s.anchor += s.anchorV;
  s.anchor -= s.anchor >> 16;
  // the chain: each crystal pulled by the thread above and below it
  for (let c = 0; c < NC; c++) {
    const up = c === 0 ? s.anchor : s.th[c - 1];
    let d = clamp((s.th[c] - up) >> 8, -300000, 300000);
    let f = -(((d >> 4) * kq) >> 12);
    if (c < NC - 1) {
      d = clamp((s.th[c] - s.th[c + 1]) >> 8, -300000, 300000);
      f -= ((d >> 4) * kq) >> 12;
    }
    s.om[c] += f + s.fd[c];
    s.om[c] -= s.om[c] >> 11;
  }
  // the thread's own stiffness damps the crystals turning against each other
  for (let c = 1; c < NC; c++) {
    const r = (s.om[c] - s.om[c - 1]) >> 5;
    s.om[c] -= r;
    s.om[c - 1] += r;
  }
  for (let c = 0; c < NC; c++) s.th[c] += s.om[c];
  // the swing of the thread's foot: a 3.3 s pendulum
  s.sv -= (s.sw * 65) >> 16;
  s.sv -= s.sv >> 9;
  s.sw += s.sv;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    background(s);
    for (let i = 0; i < NC * NS; i++) {
      s.fTh[i] = rndi(65536);
      s.fPsi[i] = rndi(1024);
      s.fSide[i] = rndi(2);
      s.fJit[i] = rndi(256) - 128;
      s.fTau[i] = rndi(256) - 128;
      s.fD[i] = rndi(256);
      s.fW[i] = rndi(256);
      s.fL[i] = rndi(256);
      s.fB[i] = rndi(256);
    }
    for (let c = 0; c < NC; c++) s.th[c] = (rndi(65536) - 32768) << 4;
    for (let i = 0; i < LGW * LGH; i++) { s.LV[i] = rndi(256); s.LT[i] = s.LV[i]; }
    s.la = 160;
    s.sa = rndi(65536) << 8;
    s.sb = rndi(65536) << 8;
    s.sc = rndi(65536) << 8;
    s.puffT = rndi(360);
    s.gustT = 1800 + rndi(3600);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one rainbow: a facet's patch of light, Lf long and Wf wide (Q8 LEDs), smeared over Ls along
// the direction (ux, uy) (Q14) from its red end at (px, py), I at full overlap, colours up to lmax
function rainbow(FB, px, py, ux, uy, Lf, Wf, Ls, I, lmax) {
  const hl = Lf >> 1, hw = Wf >> 1;
  const a0 = -hl - 256, a1 = Ls + hl + 256, b0 = hw + 256;
  // the corners, for the box to scan
  let xmin = 1 << 30, xmax = -(1 << 30), ymin = 1 << 30, ymax = -(1 << 30);
  for (let k = 0; k < 4; k++) {
    const a = k & 1 ? a1 : a0, b = k & 2 ? b0 : -b0;
    const cx = px + ((a * ux - b * uy) >> 14), cy = py + ((a * uy + b * ux) >> 14);
    if (cx < xmin) xmin = cx; if (cx > xmax) xmax = cx;
    if (cy < ymin) ymin = cy; if (cy > ymax) ymax = cy;
  }
  const x0 = clamp(xmin >> 8, 0, W), x1 = clamp((xmax >> 8) + 1, 0, W);
  const y0 = clamp(ymin >> 8, 0, H), y1 = clamp((ymax >> 8) + 1, 0, H);
  if (x0 >= x1 || y0 >= y1) return;
  const inv = idiv(1 << 20, Ls + 256);
  const sa = ux << 8, sb = -(uy << 8); // a and b, Q22, a step right
  for (let y = y0; y < y1; y++) {
    const dy = (y << 8) + 128 - py;
    const dx0 = (x0 << 8) + 128 - px;
    let a = dx0 * ux + dy * uy, b = -dx0 * uy + dy * ux;
    let q = (y * W + x0) * 3;
    for (let x = x0; x < x1; x++, a += sa, b += sb, q += 3) {
      const bb = b >> 14;
      const cb = hw + 128 - (bb < 0 ? -bb : bb);
      if (cb <= 0) continue;
      const aa = a >> 14;
      let l0 = ((aa - hl) * inv) >> 12, l1 = ((aa + hl) * inv) >> 12;
      l0 = l0 < 0 ? 0 : l0 > lmax ? lmax : l0;
      l1 = l1 < 0 ? 0 : l1 > lmax ? lmax : l1;
      if (l1 <= l0) continue;
      const ie = (I * (cb > 256 ? 256 : cb)) >> 8;
      let v = FB[q] + ((ie * (CR[l1] - CR[l0])) >> 12); FB[q] = v > 255 ? 255 : v;
      v = FB[q + 1] + ((ie * (CG[l1] - CG[l0])) >> 12); FB[q + 1] = v > 255 ? 255 : v;
      v = FB[q + 2] + ((ie * (CB[l1] - CB[l0])) >> 12); FB[q + 2] = v > 255 ? 255 : v;
    }
  }
}

// take a share (Q8) of the sun off one LED: a shadow
function shade(s, FB, x, y, k) {
  if (x < 0 || x >= W || y < 0 || y >= H || k <= 0) return;
  const q = y * W + x, L = (s.LM[q] * k) >> 8;
  for (let i = 0; i < 3; i++) {
    const v = FB[q * 3 + i] - ((SUN[i] * L) >> 8);
    FB[q * 3 + i] = v < 0 ? 0 : v;
  }
}
function add(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  let v = FB[q] + r; FB[q] = v > 255 ? 255 : v;
  v = FB[q + 1] + g; FB[q + 1] = v > 255 ? 255 : v;
  v = FB[q + 2] + b; FB[q + 2] = v > 255 ? 255 : v;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB;
  const xs = 22 * 256 + creep(s); // the stripe's middle on the top row, Q8
  sunlight(s, FB, xs);
  const n = 1 + ((s.k2 + 128) >> 8); // crystals on the thread
  const c8 = s.k1 <= 0 ? (s.k1 + 256) >> 1 : 128 + ((s.k1 * 48) >> 8); // the cut, 0 a ball .. 176 a squat prism
  const D = DIST[s.k4 + 256];
  const span = 76 + (((s.k3 + 256) * 36) >> 9); // the thread's length below its top row: 76 short, 112 long
  const foot = 8 + idiv(span * n, n + 1); // the lowest crystal's row
  // where the thread's shadow is at row y, Q8: the stripe's middle, swung at the foot
  const tx = (y) => xs + y * 24 - 512 + idiv((s.sw >> 8) * (y + 8), foot + 8);
  // the thread
  for (let y = 0; y <= foot; y++) {
    const x = tx(y) - 128, xi = x >> 8, f = x & 255;
    shade(s, FB, xi, y, (150 * (256 - f)) >> 8);
    shade(s, FB, xi + 1, y, (150 * f) >> 8);
  }
  const hh = 896 + c8 * 4; // a crystal's half height, Q8: 3.5 LEDs as a ball, 7.5 as a prism
  const wmax = 896 - c8; // its half width
  const nact = 40 * 256 - 30 * c8; // facets lit, Q8: 40 on a ball, 25 at the opening, 10 on a prism
  for (let c = 0; c < n; c++) {
    const cy = 8 + idiv(span * (c + 1), n + 1);
    const cxq = tx(cy), cyq = cy * 256 + 128;
    const t16 = s.th[c] >> 8; // the crystal's turn, Q16
    const lit = 256 - ((leaf(s, cxq, cyq) * 5) >> 3); // the sun on the crystal through the leaves
    // its shadow: an outline that narrows and widens as the facets come round
    const turn = (t16 >> 6) & 1023;
    const mod = 256 - ((((c8 * 100) >> 8) * (256 - Math.abs(cosq(turn * 3) >> 6))) >> 8) - (((256 - c8) * (Math.abs(sinq(turn * 8)) >> 6)) >> 11);
    const hwm = (wmax * mod) >> 8;
    for (let y = (cyq - hh) >> 8; y <= (cyq + hh) >> 8; y++) {
      const u = clamp(idiv(Math.abs((y << 8) + 128 - cyq) * 256, hh), 0, 256);
      const hwr = (hwm * ROUND[u]) >> 8;
      if (hwr <= 0) continue;
      for (let x = (cxq - hwr - 256) >> 8; x <= (cxq + hwr + 256) >> 8; x++) {
        const d = Math.abs((x << 8) + 128 - cxq);
        const cv = clamp(hwr + 128 - d, 0, 256);
        shade(s, FB, x, y, (cv * 190) >> 8);
      }
    }
    // the glint: light focused through the crystal, wandering inside its shadow
    {
      const gx = cxq + ((hwm * sinq(turn * 2 + c * 200)) >> 15);
      const gy = cyq + ((hh * sinq(turn * 3 + 100)) >> 15);
      const gb = ((120 + (Math.abs(cosq(turn * 5)) >> 7)) * lit) >> 8;
      const xi = (gx - 128) >> 8, yi = (gy - 128) >> 8;
      add(FB, xi, yi, gb, (gb * 236) >> 8, (gb * 200) >> 8);
      add(FB, xi + 1, yi, (gb * 3) >> 2, (gb * 170) >> 8, (gb * 140) >> 8);
      add(FB, xi, yi + 1, (gb * 3) >> 2, (gb * 170) >> 8, (gb * 140) >> 8);
      add(FB, xi + 1, yi + 1, gb >> 1, (gb * 110) >> 8, (gb * 90) >> 8);
    }
    // the rainbows
    for (let k = 0; k < NS; k++) {
      const wk = clamp(nact - k * 256, 0, 256);
      if (wk <= 0) continue;
      const i = c * NS + k;
      const wB = 6554 + s.fW[i] * 10, wP = 11796 + s.fW[i] * 15;
      const win = wB + (((wP - wB) * c8) >> 8);
      let ph = ((t16 - s.fTh[i] + 32768) & 65535) - 32768;
      if (ph <= -win || ph >= win) continue;
      const t = idiv(ph * 256, win); // -256 .. 256 across the facet's time in the sun
      const side = s.fSide[i] ? 1 : -1;
      const dmin = 14563 + s.fD[i] * 28 + (((13107 + s.fD[i] * 6) * c8) >> 8);
      const rise = 14563 + ((7282 * c8) >> 8);
      const disp = 1092 + s.fL[i] * 3 + (((2548 + s.fL[i] * 5) * c8) >> 8);
      const t2 = (t * t) >> 8;
      const dl = dmin + ((rise * t2) >> 8);
      const dd = (disp * (256 + t2)) >> 8;
      if (dl + dd >= 59000) continue; // past 81 degrees: off across the room
      const psiB = s.fPsi[i];
      const psiP = (s.fSide[i] ? 512 : 0) + ((s.fJit[i] * 60) >> 7);
      const dpsi = ((psiP - psiB + 512) & 1023) - 512;
      const psi = (psiB + ((dpsi * c8) >> 8) + ((((s.fTau[i] * (256 - c8)) >> 8) * t) >> 9)) & 1023;
      const ux = cosq(psi), uy = sinq(psi);
      const rr = (D * tanA(dl)) >> 8;
      if (rr > 120 * 256) continue; // its red end is off the wall
      const Ls = ((D * tanA(dl + dd)) >> 8) - rr;
      const sec = secA(dl);
      const Lf = ((666 + ((358 * c8) >> 8)) * sec) >> 8;
      const Wf = 717 + ((461 * c8) >> 8);
      let I = idiv((270 + (s.fB[i] >> 2) + ((60 * c8) >> 8)) * 256, sec);
      // grazing on one side of the turn, cut off by internal reflection on the other
      let lmax = 256;
      if (t * side < 0) I = (I * (256 - t2)) >> 8;
      else lmax = clamp((256 - Math.abs(t)) * 5, 0, 256);
      I = (((I * wk) >> 8) * lit) >> 8;
      if (I <= 0 || lmax <= 0) continue;
      rainbow(FB, cxq + ((rr * ux) >> 14), cyq + ((rr * uy) >> 14), ux, uy, Lf, Wf, Ls, I, lmax);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
