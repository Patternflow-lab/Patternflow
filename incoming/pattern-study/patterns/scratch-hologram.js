// ===== Patternflow pattern =====
// Title:   Scratch Hologram
// Family:  scratchholo
// Idea:    A black plate is cut with a few hundred compass arcs, and each arc shines at only one point, the point whose groove turns the lamp's light toward you, so the shining points together draw a wire figure floating behind or in front of the plate, and as the lamps wander that point runs along its arc, far points further, so the figure shows its depth, splits into a coloured copy for every lamp and breaks off where a point runs past the end of its arc.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 565; the hand-drawn scratch hologram, where a point at a depth is cut as a circular arc whose radius grows with the depth and whose glint slides along it as the light or the eye moves (William J. Beaty, hand-drawn holograms, 1995, year from memory)
// Round:   565
// ===============================
// @matrix 64x128
// @knobs Depth=-1..1, Arcs=0..4, Spread=-1..1, Frost=-1..1
//
// Knob 1: Depth. Where the figures float. At -1 they all stand out in front of the plate, larger, and swing against the lamps; at the opening one figure sits behind the plate and the next in front, so neighbours lean opposite ways; at 1 they sink deep behind it, smaller, and swing far with the lamps.
// Knob 2: Arcs. How closely the engraver set the arcs along each figure's lines, from one every seven LEDs of line to one every two, so a figure is a scatter of sparks or a solid wire.
// Knob 3: Spread. How far apart the three lamps hang. At -1 they hang together and give one pale figure; turned up they part, and each throws its own copy in amber, teal or rose, the deep parts of the copies furthest apart.
// Knob 4: Frost. How large the lamps are. At -1 they are clear bulbs, each almost a point, and every glint is one sharp point of light; turned up the bulbs are frosted and large, so each glint is drawn out along its arc in a dotted tail, longest on the deep points, until the figure comes apart into the fans of arcs it is cut from.
//
// The picture. A strip of black acrylic fills the panel, cut with one figure after another. Its arcs are invisible until a lamp catches them, and each catches it at one point only, which shines with the lamp's colour and a little of the spectrum the groove breaks it into, the colour running along the figure's wire. The points draw the figures: a tunnel of rings, a coil, a twisted ladder, a trefoil knot, a wire globe, a cube, a tetrahedron or two rings at right angles, each turned at random.
//
// The motion. The three lamps sway together, slowly and wider and narrower by turns, each with a small wander of its own, and every glint slides along its arc as they go: points cut near the plate barely move, points cut deep move far, points in front move the other way, so each figure leans and shows its depth without anything turning. A point whose glint runs past the end of its arc goes dark, so a figure frays when the lamps swing wide. Now and then a visitor's torch sweeps across in two seconds and a white copy of every figure swings through. The strip creeps up an LED and a half a second, and a figure that leaves at the top is cut anew below the last.
//
// The device twin, scratch-hologram.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 150; // ticks run before the first frame
const NFIG = 8;
const NS = 6; // figures on the strip at once
const NA = 440; // arcs for one figure at most
const SPD = 13; // the strip creeps up this many 256ths of an LED a tick, an LED and a half a second
const DENS = [36, 60, 92, 108, 122]; // arcs for each LED of a figure's lines, in 256ths
const DW = [290, 274, 256, 236, 220]; // and each glint's weight, so close-set arcs do not pile up to white
const FLEN = [330, 220, 230, 175, 520, 288, 240, 200]; // how long each figure's lines are, in LEDs
const DQ = 51200; // the eye's distance, 200 LEDs in Q8
const KR = 180; // an arc's radius for each LED of depth, in 256ths
const SPAN = 700; // an arc runs this far either side of its point, in 4096ths of a turn
const FADE = 160; // and fades over its last stretch
const STEP = 717; // a glint's tail is sampled about every LED: this many 4096ths of a turn on an arc of one LED
const HS = 176; // how far the spectrum slides as a glint goes round, in 1024ths of the table for each 4096th of a turn
const MIX = 120; // the spectrum's share of a glint's colour, in 256ths
const TORCH = 60; // ticks a torch takes to sweep across
// the three lamps, amber, teal and rose, and the torch
const LR = [255, 60, 255, 255], LG = [176, 220, 92, 250], LB = [92, 226, 172, 240];
const LI = [235, 205, 205, 255];
const LHUE = [0, 85, 170, 40];
const LSP = [131, 181, 263]; // each lamp's own small wander, in 65536ths of a turn a tick

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sn = (a) => SIN[a & 1023];
const cs = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
function hsh(a, b) {
  let h = Math.imul((a ^ 0x2545f491) >>> 0, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
// atan over the first octant by ratio small / large in Q8, in 4096ths of a turn
const AT = new Int32Array(257);
for (let r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? AT[idiv(ay * 256, ax)] : 1024 - AT[idiv(ax * 256, ay)];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}

// a glint: a 3 x 3 core spread over 4 x 4 LEDs for each quarter-LED offset, at most 64
const KER = new Int32Array(256);
{
  const C3 = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const wx = [4 - fx, fx], wy = [4 - fy, fy];
    for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
      let s = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const du = u - i, dv = v - j;
        if (du < 0 || du > 1 || dv < 0 || dv > 1) continue;
        s += C3[j * 3 + i] * wx[du] * wy[dv];
      }
      KER[(fy * 4 + fx) * 16 + v * 4 + u] = s;
    }
  }
}
// the spectrum a groove throws, 256 steps
const RB = new Int32Array(256), GB = new Int32Array(256), BB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const seg = (i * 6) >> 8, f = ((i * 6) & 255);
  const up = f, dn = 255 - f;
  const r = [255, dn, 0, 0, up, 255][seg], g = [up, 255, 255, dn, 0, 0][seg], b = [0, 0, up, 255, 255, dn][seg];
  RB[i] = 40 + ((r * 215) >> 8); GB[i] = 40 + ((g * 215) >> 8); BB[i] = 40 + ((b * 215) >> 8);
}
// each lamp's colour with the spectrum mixed in, for each step of the spectrum
const CR = new Uint8Array(1024), CG = new Uint8Array(1024), CB = new Uint8Array(1024);
for (let k = 0; k < 4; k++) for (let i = 0; i < 256; i++) {
  CR[k * 256 + i] = (LR[k] * (256 - MIX) + RB[i] * MIX) >> 8;
  CG[k * 256 + i] = (LG[k] * (256 - MIX) + GB[i] * MIX) >> 8;
  CB[k * 256 + i] = (LB[k] * (256 - MIX) + BB[i] * MIX) >> 8;
}
// light piled up on an LED to the LED's value
const TMN = 4096;
const TM = new Uint8Array(TMN);
for (let v = 0; v < TMN; v++) { const o = idiv(300 * v, v + 300); TM[v] = o > 255 ? 255 : o; }
// the tetrahedron's corners and edges
const TV = [1, 1, 1, 1, -1, -1, -1, 1, -1, -1, -1, 1];
const TE = [0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3];
// a figure, as point i of n, in Q8 LEDs, z growing away from the eye
function figPoint(f, i, n, out) {
  let x = 0, y = 0, z = 0;
  if (f === 0) { // tunnel: four rings one behind another
    const j = idiv(i * 4, n), s0 = idiv(j * n + 3, 4), s1 = idiv((j + 1) * n + 3, 4);
    const a = idiv((i - s0) * 1024, s1 - s0);
    x = (13 * 256 * cs(a)) >> 14; y = (13 * 256 * sn(a)) >> 14; z = (2 * j - 3) * 7 * 256;
  } else if (f === 1) { // a coil running away from the eye
    const a = idiv(i * 2560, n) - 1280;
    x = (14 * 256 * cs(a)) >> 14; y = (14 * 256 * sn(a)) >> 14; z = idiv(a * 16 * 256, 1024);
  } else if (f === 2) { // two strands twisted up the plate
    const m = n >> 1, s = i & 1, v = idiv((i >> 1) * 4096, m), a = ((v * 3) >> 3) + s * 512;
    x = (12 * 256 * cs(a)) >> 14; z = (12 * 256 * sn(a)) >> 14; y = -20 * 256 + ((40 * 256 * v) >> 12);
  } else if (f === 3) { // trefoil knot
    const t = idiv(i * 1024, n);
    x = (7 * 256 * (sn(t) + 2 * sn(2 * t))) >> 14;
    y = (7 * 256 * (cs(t) - 2 * cs(2 * t))) >> 14;
    z = -((9 * 256 * sn(3 * t)) >> 14);
  } else if (f === 4) { // wire globe: three meridians and three parallels
    const c = idiv(i * 6, n), s0 = idiv(c * n + 5, 6), s1 = idiv((c + 1) * n + 5, 6);
    const a = idiv((i - s0) * 1024, s1 - s0);
    if (c < 3) {
      const p = c * 171, rc = (16 * 256 * cs(a)) >> 14;
      x = (rc * cs(p)) >> 14; z = (rc * sn(p)) >> 14; y = (16 * 256 * sn(a)) >> 14;
    } else {
      const b = (c - 4) * 150, rc = (16 * 256 * cs(b)) >> 14;
      x = (rc * cs(a)) >> 14; z = (rc * sn(a)) >> 14; y = (16 * 256 * sn(b)) >> 14;
    }
  } else if (f === 5) { // cube edges
    const e = idiv(i * 12, n), s0 = idiv(e * n + 11, 12), s1 = idiv((e + 1) * n + 11, 12);
    const v = -12 * 256 + idiv((i - s0) * 24 * 256, s1 - s0);
    const p = (e & 1) ? 12 * 256 : -12 * 256, q = (e & 2) ? 12 * 256 : -12 * 256, ax = e >> 2;
    if (ax === 0) { x = v; y = p; z = q; } else if (ax === 1) { x = p; y = v; z = q; } else { x = p; y = q; z = v; }
  } else if (f === 6) { // tetrahedron: six edges between four corners of a cube
    const e = idiv(i * 6, n), s0 = idiv(e * n + 5, 6), s1 = idiv((e + 1) * n + 5, 6);
    const u = idiv((i - s0) * 256, s1 - s0);
    const a = TE[e * 2], b = TE[e * 2 + 1];
    x = 14 * (TV[a * 3] * (256 - u) + TV[b * 3] * u);
    y = 14 * (TV[a * 3 + 1] * (256 - u) + TV[b * 3 + 1] * u);
    z = 14 * (TV[a * 3 + 2] * (256 - u) + TV[b * 3 + 2] * u);
  } else { // two rings at right angles, as in a gimbal
    const c = idiv(i * 2, n), s0 = idiv(c * n + 1, 2), s1 = idiv((c + 1) * n + 1, 2);
    const a = idiv((i - s0) * 1024, s1 - s0);
    if (c === 0) { x = (16 * 256 * cs(a)) >> 14; y = (16 * 256 * sn(a)) >> 14; }
    else { y = (16 * 256 * cs(a)) >> 14; z = (16 * 256 * sn(a)) >> 14; }
  }
  out[0] = x; out[1] = y; out[2] = z;
}

function newState() {
  const fig = () => new Int32Array(NS);
  return {
    init: 0, acc: 0, now: 0, k1: 0, k2: 512, k3: 0, k4: 15, cutK1: -999, cutN: -1,
    f: fig(), yaw: fig(), pit: fig(), rol: fig(), sc: fig(), X0: fig(), y: fig(), zo: fig(), seed: fig(), room: fig(), n: fig(),
    ax: new Int32Array(NS * NA), ay: new Int32Array(NS * NA), zr: new Int32Array(NS * NA), st: new Int32Array(NS * NA),
    q: new Uint8Array(NS * NA), hp: new Uint8Array(NS * NA),
    ph: new Int32Array(6), th: new Int32Array(4),
    torchT: 0, tAge: -1, tDir: 1,
    pt: new Int32Array(3), acc3: new Int32Array(NPX * 3),
  };
}

// cut the arcs of figure j for the current Depth and Arcs
function cut(s, j) {
  const f = s.f[j], sc = s.sc[j];
  const ls = (FLEN[f] * sc) >> 8;
  let n = (ls * DENS[s.k2 >> 8]) >> 8;
  if (n > NA) n = NA;
  s.n[j] = n;
  s.room[j] = 34 + idiv(ls, 14);
  const pt = s.pt;
  const cy = cs(s.yaw[j]), sy = sn(s.yaw[j]), cp = cs(s.pit[j]), sp = sn(s.pit[j]), cr = cs(s.rol[j]), sr = sn(s.rol[j]);
  const zo = s.zo[j] + s.k1 * 32;
  for (let m = 0; m < n; m++) {
    figPoint(f, m, n, pt);
    let x = pt[0], y = pt[1], z = pt[2];
    // roll about the eye's axis, then pitch, then yaw
    let t = (x * cr - y * sr) >> 14; y = (x * sr + y * cr) >> 14; x = t;
    t = (y * cp - z * sp) >> 14; z = (y * sp + z * cp) >> 14; y = t;
    t = (x * cy + z * sy) >> 14; z = (z * cy - x * sy) >> 14; x = t;
    x = (x * sc) >> 8; y = (y * sc) >> 8; z = ((z * sc) >> 8) + zo;
    const pf = idiv(DQ * 256, DQ + z);
    const i = j * NA + m;
    s.ax[i] = s.X0[j] + ((x * pf) >> 8);
    s.ay[i] = (y * pf) >> 8;
    const zr = (z * KR) >> 8;
    s.zr[i] = zr;
    const ar = zr < 0 ? -zr : zr;
    s.st[i] = ar < 64 ? 4096 : idiv(STEP * 256, ar);
    const h = hsh(s.seed[j], m);
    s.q[i] = 150 + (h & 105);
    s.hp[i] = (idiv(m * 512, n) + (s.seed[j] >>> 24) + ((h >>> 8) & 31) - 16) & 255;
  }
}

// the next figure on the strip goes into slot j, below the lowest one b
function spawn(s, j, b) {
  let f = rndi(NFIG - 1);
  if (f >= s.f[b]) f++;
  s.f[j] = f;
  s.yaw[j] = rndi(400) - 200;
  s.pit[j] = rndi(320) - 160;
  s.rol[j] = rndi(1024);
  s.sc[j] = 184 + rndi(72);
  s.X0[j] = (22 << 8) + rndi(20 << 8);
  const d = (8 + rndi(10)) * 256;
  s.zo[j] = s.zo[b] > 0 ? -d : d;
  s.seed[j] = rnd32() | 1;
  cut(s, j);
  s.y[j] = s.y[b] + ((s.room[b] + s.room[j]) << 7);
}

function tick(s) {
  s.now++;
  // the lamps sway together, now near the middle and now wide, and each wanders a little on its own
  for (let k = 0; k < 3; k++) s.ph[k] = (s.ph[k] + LSP[k]) & 65535;
  s.ph[3] = (s.ph[3] + 139) & 65535;
  s.ph[4] = (s.ph[4] + 311) & 65535;
  s.ph[5] = (s.ph[5] + 37) & 65535;
  const env = 96 + ((160 * (16384 + sn(s.ph[5] >> 6))) >> 15);
  const sway = (((380 * sn(s.ph[3] >> 6) + 170 * sn(s.ph[4] >> 6)) >> 14) * env) >> 8;
  const S = ((s.k3 + 256) * 440) >> 9;
  for (let k = 0; k < 3; k++) s.th[k] = sway + (k - 1) * S + ((50 * sn((s.ph[k] >> 6) + k * 341)) >> 14);
  // a visitor's torch
  if (s.tAge >= 0) {
    s.tAge++;
    if (s.tAge > TORCH) s.tAge = -1;
  } else if (--s.torchT <= 0) {
    s.tAge = 0;
    s.tDir = (rnd32() & 1) ? 1 : -1;
    s.torchT = 750 + rndi(1350);
  }
  if (s.tAge >= 0) s.th[3] = s.tDir * (-1000 + idiv(s.tAge * 2000, TORCH));
  // the strip creeps up, and a figure gone off the top comes back cut anew below the lowest
  let top = 0, bot = 0;
  for (let j = 0; j < NS; j++) {
    s.y[j] -= SPD;
    if (s.y[j] < s.y[top]) top = j;
    if (s.y[j] > s.y[bot]) bot = j;
  }
  if (s.y[bot] < (H + 72) << 8) spawn(s, top, bot);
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
    // the strip opens on a trefoil knot behind the plate above a tunnel of rings in front
    s.f[0] = 3; s.yaw[0] = 90; s.pit[0] = -60; s.rol[0] = 40; s.sc[0] = 236; s.X0[0] = 32 << 8; s.zo[0] = 14 * 256; s.seed[0] = 0x1d2c3b4b;
    s.f[1] = 0; s.yaw[1] = 120; s.pit[1] = -90; s.rol[1] = 0; s.sc[1] = 228; s.X0[1] = 32 << 8; s.zo[1] = -14 * 256; s.seed[1] = 0x5e1f0a37;
    s.cutK1 = s.k1; s.cutN = s.k2 >> 8;
    cut(s, 0); cut(s, 1);
    s.y[0] = 40 << 8;
    s.y[1] = s.y[0] + ((s.room[0] + s.room[1]) << 7);
    for (let j = 2; j < NS; j++) s.y[j] = -(1000 << 8) - j;
    for (let k = 0; k < 6; k++) s.ph[k] = rnd32() >>> 16;
    s.torchT = 300 + rndi(900);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (s.k1 !== s.cutK1 || (s.k2 >> 8) !== s.cutN) {
    s.cutK1 = s.k1; s.cutN = s.k2 >> 8;
    for (let j = 0; j < NS; j++) cut(s, j);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

function lampI(s, k) {
  if (k < 3) return LI[k];
  const e = s.tAge < 15 ? s.tAge : TORCH - s.tAge < 15 ? TORCH - s.tAge : 15;
  return idiv(LI[3] * e, 15);
}

// one glint of arc i at angle a, with weight g, added into the light buffer
function splat(s, i, a, g, k, oy, a3) {
  const zr = s.zr[i];
  const gx = s.ax[i] + ((zr * sn(a >> 2)) >> 14);
  const gy = s.ay[i] - ((zr * (16384 - cs(a >> 2))) >> 14) + oy;
  const px = gx >> 8, py = gy >> 8;
  if (px < -2 || px > W || py < -2 || py > H) return;
  const ci = (k << 8) + ((((a * HS) >> 10) + s.hp[i] + LHUE[k]) & 255);
  const cr = CR[ci], cg = CG[ci], cb = CB[ci];
  const kb = (((gy >> 6) & 3) * 4 + ((gx >> 6) & 3)) * 16;
  if (px >= 1 && px <= W - 3 && py >= 1 && py <= H - 3) {
    let j = ((py - 1) * W + px - 1) * 3;
    for (let v = 0; v < 4; v++, j += (W - 4) * 3) {
      for (let u = 0; u < 4; u++, j += 3) {
        const w = KER[kb + v * 4 + u] * g;
        a3[j] += (w * cr) >> 13; a3[j + 1] += (w * cg) >> 13; a3[j + 2] += (w * cb) >> 13;
      }
    }
    return;
  }
  for (let v = 0; v < 4; v++) {
    const y = py - 1 + v;
    if (y < 0 || y >= H) continue;
    for (let u = 0; u < 4; u++) {
      const x = px - 1 + u;
      if (x < 0 || x >= W) continue;
      const kk = KER[kb + v * 4 + u];
      if (kk === 0) continue;
      const w = kk * g;
      const j = (y * W + x) * 3;
      a3[j] += (w * cr) >> 13; a3[j + 1] += (w * cg) >> 13; a3[j + 2] += (w * cb) >> 13;
    }
  }
}

// a point of a glint's tail, one LED shared between its four neighbours
function dot(s, i, a, g, k, oy, a3) {
  const zr = s.zr[i];
  const gx = s.ax[i] + ((zr * sn(a >> 2)) >> 14);
  const gy = s.ay[i] - ((zr * (16384 - cs(a >> 2))) >> 14) + oy;
  const px = gx >> 8, py = gy >> 8;
  if (px < -1 || px >= W || py < -1 || py >= H) return;
  const ci = (k << 8) + ((((a * HS) >> 10) + s.hp[i] + LHUE[k]) & 255);
  const cr = CR[ci], cg = CG[ci], cb = CB[ci];
  const fx = (gx >> 4) & 15, fy = (gy >> 4) & 15;
  if (px >= 0 && px < W - 1 && py >= 0 && py < H - 1) {
    const j = (py * W + px) * 3, gl = (16 - fy) * g, gh = fy * g;
    let w = (16 - fx) * gl;
    a3[j] += (w * cr) >> 14; a3[j + 1] += (w * cg) >> 14; a3[j + 2] += (w * cb) >> 14;
    w = fx * gl;
    a3[j + 3] += (w * cr) >> 14; a3[j + 4] += (w * cg) >> 14; a3[j + 5] += (w * cb) >> 14;
    const j2 = j + W * 3;
    w = (16 - fx) * gh;
    a3[j2] += (w * cr) >> 14; a3[j2 + 1] += (w * cg) >> 14; a3[j2 + 2] += (w * cb) >> 14;
    w = fx * gh;
    a3[j2 + 3] += (w * cr) >> 14; a3[j2 + 4] += (w * cg) >> 14; a3[j2 + 5] += (w * cb) >> 14;
    return;
  }
  for (let v = 0; v < 2; v++) {
    const y = py + v;
    if (y < 0 || y >= H) continue;
    const wy = v ? fy : 16 - fy;
    for (let u = 0; u < 2; u++) {
      const x = px + u;
      if (x < 0 || x >= W) continue;
      const w = (u ? fx : 16 - fx) * wy * g;
      const j = (y * W + x) * 3;
      a3[j] += (w * cr) >> 14; a3[j + 1] += (w * cg) >> 14; a3[j + 2] += (w * cb) >> 14;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const a3 = s.acc3;
  a3.fill(0);
  const nl = s.tAge >= 0 ? 4 : 3;
  const fr = s.k4 + 256;
  // how far a glint is drawn out along its arc either way, in 4096ths of a turn, and its steps
  const f3 = (((fr * fr) >> 9) * fr) >> 9;
  const TL = 24 + ((f3 * 376) >> 9);
  const tmin = idiv(TL, 4) + 1;
  const dw = DW[s.k2 >> 8];
  // clear bulbs below the middle of the lower half make each glint a sharp point
  const sharp = fr < 128;
  // the glints, each drawn out along its arc by the size of the lamp
  for (let j = 0; j < NS; j++) {
    const oy = s.y[j];
    if (oy < -(80 << 8) || oy > (H + 80) << 8) continue;
    const i0 = j * NA, i1 = i0 + s.n[j];
    for (let k = 0; k < nl; k++) {
      const I = lampI(s, k);
      if (I === 0) continue;
      const th = s.th[k];
      for (let i = i0; i < i1; i++) {
        // an arc wholly above or below the panel shows nothing
        const zr = s.zr[i], cy = (s.ay[i] + oy) >> 8, r = (zr < 0 ? -zr : zr) >> 8;
        if (cy + r < -3 || cy - r > H + 3) continue;
        // the lamp is near, so an arc further left sees it further round
        const a = th - (((s.ax[i] - 8192) * 480) >> 16);
        const aa = a < 0 ? -a : a;
        if (aa >= SPAN) continue;
        let g = (((I * s.q[i]) >> 8) * dw) >> 8;
        if (aa > SPAN - FADE) g = idiv(g * (SPAN - aa), FADE);
        const step = s.st[i] > tmin ? s.st[i] : tmin;
        const ns = idiv(TL, step);
        g = idiv(g * 24, 20 + 11 * ns);
        if (sharp) dot(s, i, a, g << 1, k, oy, a3);
        else splat(s, i, a, g, k, oy, a3);
        for (let d = step; d <= TL; d += step) {
          const gt = idiv(g * (TL - d + 16), TL + 16);
          const p = a + d, q = a - d;
          if ((p < 0 ? -p : p) < SPAN) dot(s, i, p, gt, k, oy, a3);
          if ((q < 0 ? -q : q) < SPAN) dot(s, i, q, gt, k, oy, a3);
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = a3[i], g = a3[i + 1], b = a3[i + 2];
      r = r >= TMN ? TMN - 1 : r; g = g >= TMN ? TMN - 1 : g; b = b >= TMN ? TMN - 1 : b;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
