// ===== Patternflow pattern =====
// Title:   Cord Board
// Family:  cordboard
// Idea:    Calls light lamps on a wall of jacks and an operator answers each one with a pair of cords from the shelf below, one plug into the line that called and one into the line it asks for, so the cords stand up from the shelf in crossing V's that thicken into a thicket at the busy hour, swing as they are plugged and drop back into the shelf when the call is done.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 545; the manual cord switchboard, where a calling line lights its lamp and an operator joins it to the called line with a pair of weighted cords from the keyshelf
// Round:   545
// ===============================
// @matrix 64x128
// @knobs Rush=-1..1, Towns=0..4, Tidy=-1..1, Sag=-1..1
//
// Knob 1: Rush. How many calls come in. At -1 a quiet night with a cord or two standing and long dark gaps; at the opening, 0, a working afternoon with most of the pairs up and a call or two waiting; at 1 the rush, every pair up, lamps queuing on the board and flashing while they wait.
// Knob 2: Towns. How many towns the board serves, one to five, side by side across it. Ninety-two calls in a hundred stay in the caller's own town, so with one town the V's open across the whole board and with five they close into narrow fans over their own strip.
// Knob 3: Tidy. How the operators pick a pair for a call. At -1 they take any free pair and the cords cross the board diagonally into a tangle; at the opening the nearest free pair no more than three pairs from the lamp's column, so a call waits rather than send a cord across the board; at 1 only the pair under that column or the one beside it, so the cords rise straight and calls wait their turn.
// Knob 4: Sag. How much slack the cord weights leave. At -1 every cord runs taut and straight from its hole to its plug like a string drawn tight; at the opening a gentle belly; at 1 they belly out to their own sides, front cords to the left and back cords to the right, so a pair stands as a loose loop, and they swing wide when they are plugged.
//
// The picture. A dark walnut board fills the panel above a leather keyshelf. On the board twelve columns and sixteen rows of nickel jacks each sit under a small amber line lamp. On the shelf's back edge twelve pairs of plugs stand in their holes, each pair in its own cloth colour, with a red supervisory lamp under every cord and one key between them that the operator throws back to listen and forward to ring. A cord in use runs from its hole up to its plug in a jack, lit from the left with a cloth weave along it and a soft shadow on the board behind, and lies over the older cords it crosses.
//
// The calls. A line that calls lights its lamp. An operator picks a free pair, lifts the front plug up and over into the calling jack, and the lamp goes out; after asking the number the operator lifts the back plug into the called line. The call lasts five to twenty seconds. When it ends both supervisory lamps light, and a moment later both plugs come down into their holes. A cord swings when its plug goes in and when it comes out. A lamp that waits more than three seconds starts to flash. The calls come at a rate that swells and slackens on 173- and 61-second swells, and every one to three minutes a flurry of calls comes in at once. The first update runs forty seconds of calls so the board opens busy.
//
// The device twin, cord-board.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // the board runs 30 ticks a second
const WARM = 1200; // ticks run before the first frame
const JC = 12, JR = 16, NJ = JC * JR; // jacks
const NP = 12; // cord pairs
const SHELF = 104; // first row of the keyshelf
const LIFT = 13; // a plug's travel per tick, Q8 of the way
const DROP = 26;
const HW = 282; // a cord's half width, Q8 LEDs
// the pairs' cloth: crimson, emerald, ochre, cobalt, ivory, plum
const CLOTH = [214, 34, 40, 26, 150, 72, 226, 150, 34, 40, 84, 212, 214, 200, 168, 160, 52, 150];
const jx = (c) => 4 + c * 5; // a jack's left column
const jy = (r) => 6 + r * 6; // a jack's top row; its lamp is the two rows above
const hx = (p, k) => 2 + p * 5 + k * 2; // a cord's hole on the shelf, front (k = 0) and back (k = 1)

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// the call rate by Rush, Q16 calls a tick: 0.15 a second at -1, 0.69 at the middle, 3.1 at 1
const RATE = new Int32Array(513);
{
  let v = 327 * 256;
  for (let i = 0; i <= 512; i++) { RATE[i] = v >> 8; v = Math.floor((v * 65929) / 65536); }
}
// a cord's cross-section, 16 sub-LED offsets by 4 taps: coverage and shade, Q8
const COV = new Int32Array(64), LUM = new Int32Array(64);
for (let b = 0; b < 16; b++) {
  const f = b * 16 + 8;
  for (let i = 0; i < 4; i++) {
    const lo = (i - 1) * 256 - f, hi = lo + 256;
    const ov = Math.min(hi, HW) - Math.max(lo, -HW);
    COV[b * 4 + i] = ov <= 0 ? 0 : ov > 255 ? 255 : ov;
    const uq = idiv((lo + 128) * 256, HW);
    let l = 150 - ((uq * 80) >> 8);
    if (uq > -200 && uq < -60) l += 50;
    LUM[b * 4 + i] = l < 40 ? 40 : l > 255 ? 255 : l;
  }
}
// a lit lamp's glow around its 2 x 2 glass, offsets -3..4 by -3..4, Q8
const GLOW = new Int32Array(64);
for (let oy = -3; oy <= 4; oy++) for (let ox = -3; ox <= 4; ox++) {
  const dx = 2 * ox - 1, dy = 2 * oy - 1;
  const d2 = dx * dx + dy * dy;
  GLOW[(oy + 3) * 8 + ox + 3] = Math.max(0, idiv(2600, 8 + d2) - 26);
}

function newState() {
  return {
    init: 0, acc: 0, tick: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    busy: new Uint8Array(NJ), // a line is in a call or calling
    lampT: new Int32Array(NJ), // tick its lamp lit, -1 when dark
    q: new Int32Array(64), qn: 0, // calls waiting, oldest first
    st: new Int32Array(NP), pa: new Int32Array(NP), pb: new Int32Array(NP), tm: new Int32Array(NP),
    u: new Int32Array(NP * 2), // each plug's way from its hole to its jack, Q8
    sw: new Int32Array(NP * 2), sv: new Int32Array(NP * 2), // each cord's swing and its speed, Q8 LEDs
    sup: new Uint8Array(NP * 2),
    t0: new Int32Array(NP), // tick each pair took its call
    ph1: 0, ph2: 0, // the swells, Q16 of a turn
    burstT: 0, burstN: 0,
    BG: new Uint8Array(NPX * 3), FB: new Uint8Array(NPX * 3),
  };
}

// the board, the jacks, the dark lamps and the shelf, drawn once
function background(s) {
  const BG = s.BG;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    let r, g, b;
    if (y < SHELF) {
      // walnut: a slow grain down the board, a little lighter toward the top rail
      const gr = (sinq(x * 61 + (sinq(y * 5 + x * 17) >> 9)) >> 11) + (sinq(x * 23 + y * 2) >> 12);
      const lift = y < 2 ? 18 - y * 8 : 0;
      r = 22 + gr + lift; g = 13 + (gr >> 1) + (lift >> 1); b = 8 + (gr >> 2) + (lift >> 2);
    } else if (y === SHELF) { r = 84; g = 56; b = 32; }
    else if (y === SHELF + 1) { r = 50; g = 33; b = 20; }
    else if (y < 122) {
      // leather, lighter toward its front edge
      const t = y - SHELF;
      r = 34 + t; g = 23 + ((t * 5) >> 3); b = 15 + (t >> 1);
    } else if (y === 122) { r = 104; g = 70; b = 42; }
    else { r = 46; g = 30; b = 18; }
    BG[q] = r < 0 ? 0 : r; BG[q + 1] = g < 0 ? 0 : g; BG[q + 2] = b < 0 ? 0 : b;
  }
  const px = (x, y, r, g, b) => { const q = (y * W + x) * 3; BG[q] = r; BG[q + 1] = g; BG[q + 2] = b; };
  for (let r = 0; r < JR; r++) for (let c = 0; c < JC; c++) {
    const x = jx(c), y = jy(r);
    px(x, y, 70, 68, 64); px(x + 1, y, 48, 47, 44); px(x, y + 1, 44, 43, 40); px(x + 1, y + 1, 8, 8, 9);
    px(x, y - 2, 40, 26, 12); px(x + 1, y - 2, 34, 22, 10); px(x, y - 1, 32, 20, 9); px(x + 1, y - 1, 28, 18, 8);
  }
  // the slot each pair's key stands in
  for (let p = 0; p < NP; p++) { px(3 + p * 5, 117, 14, 10, 7); px(4 + p * 5, 117, 10, 7, 5); }
}

function enqueue(s, j) {
  if (s.busy[j] || s.qn >= 64) return;
  s.busy[j] = 1;
  s.lampT[j] = s.tick;
  s.q[s.qn++] = j;
}

function kick(s, i, lo, span) {
  const k = lo + rndi(span);
  s.sv[i] += rndi(2) ? k : -k;
}

// the free pair an operator picks for a calling line in column c, or -1
function pickPair(s, c) {
  const tq = s.k3 + 256; // 0..512
  const wd = tq >> 1, rr = 528 - tq;
  const maxd = 1 + (((512 - tq) * (512 - tq)) >> 15); // how many pairs away the operator reaches: 9, 3 at the opening, 1
  let best = -1, bc = 0x7fffffff;
  for (let p = 0; p < NP; p++) {
    const n = rndi(rr);
    if (s.st[p] !== 0) continue;
    const d = p > c ? p - c : c - p;
    if (d > maxd) continue;
    const cost = d * wd + n;
    if (cost < bc) { bc = cost; best = p; }
  }
  return best;
}

// the line a caller asks for: 8 calls in 100 go to another town, the rest stay in the
// caller's own columns
function pickCalled(s, a) {
  const towns = 1 + ((s.k2 + 128) >> 8);
  const ta = idiv((a % JC) * towns, JC);
  const c0 = idiv(ta * JC + towns - 1, towns), c1 = idiv((ta + 1) * JC + towns - 1, towns);
  const local = towns === 1 || rndi(100) >= 8;
  for (let k = 0; k < 16; k++) {
    let b;
    if (local) { const c = c0 + rndi(c1 - c0); const r = rndi(JR); b = r * JC + c; }
    else b = rndi(NJ);
    if (b === a || s.busy[b]) continue;
    return b;
  }
  return -1;
}

function tick(s) {
  s.tick++;
  // the swells of the day and the call rate
  s.ph1 = (s.ph1 + 13) & 0xffff; // 173 s a swell
  s.ph2 = (s.ph2 + 36) & 0xffff; // 61 s
  const day = 256 + ((sinq(s.ph1 >> 6) * 92) >> 14) + ((sinq(s.ph2 >> 6) * 44) >> 14);
  const lam = (RATE[s.k1 + 256] * day) >> 8;
  if ((rnd32() >>> 16) < lam) enqueue(s, rndi(NJ));
  if (s.tick >= s.burstT) {
    s.burstT = s.tick + 2100 + rndi(3600);
    s.burstN = 5 + rndi(6);
  }
  if (s.burstN > 0 && (s.tick & 3) === 0) { s.burstN--; enqueue(s, rndi(NJ)); }
  // the oldest waiting calls that a free pair can take
  for (let i = 0; i < s.qn && i < 3; i++) {
    const j = s.q[i];
    if (s.tick - s.lampT[j] < 12) break;
    const p = pickPair(s, j % JC);
    if (p < 0) continue;
    for (let k = i; k < s.qn - 1; k++) s.q[k] = s.q[k + 1];
    s.qn--;
    s.st[p] = 1; s.pa[p] = j; s.pb[p] = -1; s.t0[p] = s.tick;
    break;
  }
  for (let p = 0; p < NP; p++) {
    const f = p * 2, b = f + 1;
    switch (s.st[p]) {
      case 1: // the front plug goes up into the calling jack
        s.u[f] += LIFT;
        if (s.u[f] >= 256) {
          s.u[f] = 256; s.lampT[s.pa[p]] = -1;
          kick(s, f, 90, 140);
          s.st[p] = 2; s.tm[p] = 15 + rndi(30);
        }
        break;
      case 2: // asking the number
        if (--s.tm[p] <= 0) {
          const c = pickCalled(s, s.pa[p]);
          if (c < 0) { s.st[p] = 5; s.tm[p] = 8; s.sup[f] = 1; }
          else { s.busy[c] = 1; s.pb[p] = c; s.st[p] = 3; }
        }
        break;
      case 3: // the back plug goes up into the called jack
        s.u[b] += LIFT;
        if (s.u[b] >= 256) {
          s.u[b] = 256; kick(s, b, 90, 140);
          s.st[p] = 4; s.tm[p] = 150 + rndi(450);
        }
        break;
      case 4: // talking
        if (--s.tm[p] <= 0) { s.st[p] = 5; s.tm[p] = 10 + rndi(24); s.sup[f] = 1; s.sup[b] = s.pb[p] >= 0 ? 1 : 0; }
        break;
      case 5: // both lamps on the shelf say the call is done
        if (--s.tm[p] <= 0) { s.st[p] = 6; kick(s, f, 40, 80); kick(s, b, 40, 80); }
        break;
      case 6: // both plugs come down
        s.u[f] -= DROP; s.u[b] -= DROP;
        if (s.u[f] <= 0 && s.u[b] <= 0) {
          s.u[f] = 0; s.u[b] = 0; s.sup[f] = 0; s.sup[b] = 0;
          s.busy[s.pa[p]] = 0;
          if (s.pb[p] >= 0) s.busy[s.pb[p]] = 0;
          s.st[p] = 0;
        }
        if (s.u[f] < 0) s.u[f] = 0;
        if (s.u[b] < 0) s.u[b] = 0;
        break;
    }
  }
  // the swing: a weight on a string, a little damped
  for (let i = 0; i < NP * 2; i++) {
    s.sv[i] -= (s.sw[i] * 7) >> 8;
    s.sv[i] -= (s.sv[i] * 9) >> 8;
    s.sw[i] += s.sv[i];
  }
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
    for (let j = 0; j < NJ; j++) s.lampT[j] = -1;
    s.ph1 = rndi(65536); s.ph2 = rndi(65536);
    s.burstT = 900 + rndi(2400);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one cord's cross-section painted across a row (ym = 1) or a column (ym = 0)
function span(FB, major, c, ym, cr, cg, cb, braid) {
  const base = (c >> 8) - 1, t = ((c & 255) >> 4) * 4;
  for (let i = 0; i < 4; i++) {
    const cov = COV[t + i];
    if (cov === 0) continue;
    const m = base + i;
    let x, y;
    if (ym) { x = m; y = major; } else { x = major; y = m; }
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const l = LUM[t + i] + braid;
    const q = (y * W + x) * 3;
    FB[q] += ((((cr * l) >> 8) - FB[q]) * cov) >> 8;
    FB[q + 1] += ((((cg * l) >> 8) - FB[q + 1]) * cov) >> 8;
    FB[q + 2] += ((((cb * l) >> 8) - FB[q + 2]) * cov) >> 8;
  }
}

// a cord's shadow on the board: the same cross-section darkening what is behind
function shade(FB, major, c, ym) {
  const base = (c >> 8) - 1, t = ((c & 255) >> 4) * 4;
  for (let i = 0; i < 4; i++) {
    const cov = COV[t + i];
    if (cov === 0) continue;
    const m = base + i;
    let x, y;
    if (ym) { x = m; y = major; } else { x = major; y = m; }
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const q = (y * W + x) * 3;
    const k = (cov * 150) >> 8;
    FB[q] -= (FB[q] * k) >> 8; FB[q + 1] -= (FB[q + 1] * k) >> 8; FB[q + 2] -= (FB[q + 2] * k) >> 8;
  }
}

// a thick segment between two Q8 points, stepped along its longer axis, half open
function segment(FB, x0, y0, x1, y1, col, id, shadow) {
  const adx = x1 > x0 ? x1 - x0 : x0 - x1, ady = y1 > y0 ? y1 - y0 : y0 - y1;
  if (ady >= adx) {
    if (ady === 0) return;
    if (y1 < y0) { let t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; }
    const sl = idiv((x1 - x0) * 256, y1 - y0);
    const r0 = (y0 + 127) >> 8, r1 = (y1 + 127) >> 8;
    for (let r = r0; r < r1; r++) {
      const c = x0 + ((((r << 8) + 128 - y0) * sl) >> 8);
      if (shadow) shade(FB, r, c, 1);
      else span(FB, r, c, 1, CLOTH[col], CLOTH[col + 1], CLOTH[col + 2], ((r + id) & 2) ? 14 : -14);
    }
  } else {
    if (x1 < x0) { let t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; }
    const sl = idiv((y1 - y0) * 256, x1 - x0);
    const r0 = (x0 + 127) >> 8, r1 = (x1 + 127) >> 8;
    for (let r = r0; r < r1; r++) {
      const c = y0 + ((((r << 8) + 128 - x0) * sl) >> 8);
      if (shadow) shade(FB, r, c, 0);
      else span(FB, r, c, 0, CLOTH[col], CLOTH[col + 1], CLOTH[col + 2], ((r + id) & 2) ? 14 : -14);
    }
  }
}

// where a plug is: its top-left LED, Q8, partway from its hole up and over to its jack
function plugAt(s, i, j, out) {
  const p = i >> 1, k = i & 1;
  const ax = hx(p, k) << 8, ay = (SHELF - 3) << 8;
  const bx = jx(j % JC) << 8, by = jy((j / JC) | 0) << 8;
  // a hand eases a plug out of its hole and into the jack; the weight pulls it straight back
  const u0 = s.u[i];
  const u = s.st[p] === 6 ? u0 : (u0 * u0 * (768 - 2 * u0)) >> 16;
  // up first, then over: the control point sits above the hole at the jack's height
  const x1 = ax, y1 = ay + (((by - ay) * u) >> 8);
  const x2 = ax + (((bx - ax) * u) >> 8), y2 = by;
  out[0] = x1 + (((x2 - x1) * u) >> 8);
  out[1] = y1 + (((y2 - y1) * u) >> 8);
}

const PT = new Int32Array(2);
const ORD = new Int32Array(NP);
const XS = new Int32Array(40), YS = new Int32Array(40);

// the points of one cord, from its plug's foot down to its hole, into XS and YS; returns how many
function cordPoints(s, i, j) {
  plugAt(s, i, j, PT);
  const tx = PT[0] + 256, ty = PT[1] + (4 << 8); // the foot of the plug
  const p = i >> 1, k = i & 1;
  const bx = (hx(p, k) + 1) << 8, by = (SHELF - 1) << 8;
  const slack = (s.k4 + 256) >> 1; // 0..256
  const mx = (tx + bx) >> 1, my = (ty + by) >> 1;
  // the cord's belly falls toward a point on the shelf under its plug and out to the
  // cord's own side, front cords to the left and back cords to the right, up to a
  // quarter of the cord's height and growing with the square of the slack
  const lean = by > ty ? (((by - ty) >> 2) * slack) >> 8 : 0;
  const px = k ? tx + lean : tx - lean;
  let cx = mx + (((px - mx) * slack) >> 8), cy = my + (((by - my) * slack) >> 8);
  cx += (s.sw[i] * (48 + slack)) >> 8;
  const ex = Math.abs(cx - tx) + Math.abs(bx - cx), ey = Math.abs(cy - ty) + Math.abs(by - cy);
  let n = 3 + ((ex > ey ? ex + (ey >> 1) : ey + (ex >> 1)) >> 10);
  if (n > 39) n = 39;
  const stp = idiv(65536, n);
  for (let m = 0; m <= n; m++) {
    const t = m === n ? 256 : (m * stp) >> 8;
    const ax = tx + (((cx - tx) * t) >> 8), ay = ty + (((cy - ty) * t) >> 8);
    const bx2 = cx + (((bx - cx) * t) >> 8), by2 = cy + (((by - cy) * t) >> 8);
    XS[m] = ax + (((bx2 - ax) * t) >> 8);
    YS[m] = ay + (((by2 - ay) * t) >> 8);
  }
  return n;
}

function glow(FB, x, y, r, g, b) {
  for (let oy = -3; oy <= 4; oy++) {
    const yy = y + oy;
    if (yy < 0 || yy >= H) continue;
    for (let ox = -3; ox <= 4; ox++) {
      const xx = x + ox;
      if (xx < 0 || xx >= W) continue;
      const w = GLOW[(oy + 3) * 8 + ox + 3];
      if (w === 0) continue;
      const q = (yy * W + xx) * 3;
      const vr = FB[q] + ((r * w) >> 8), vg = FB[q + 1] + ((g * w) >> 8), vb = FB[q + 2] + ((b * w) >> 8);
      FB[q] = vr > 255 ? 255 : vr; FB[q + 1] = vg > 255 ? 255 : vg; FB[q + 2] = vb > 255 ? 255 : vb;
    }
  }
}

function put(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  FB[q] = r; FB[q + 1] = g; FB[q + 2] = b;
}

function plugSprite(FB, x, y, col) {
  put(FB, x, y, 214, 212, 204); put(FB, x + 1, y, 160, 158, 152);
  put(FB, x, y + 1, 176, 174, 168); put(FB, x + 1, y + 1, 118, 116, 112);
  put(FB, x, y + 2, 138, 136, 132); put(FB, x + 1, y + 2, 92, 90, 88);
  put(FB, x, y + 3, (CLOTH[col] * 150) >> 8, (CLOTH[col + 1] * 150) >> 8, (CLOTH[col + 2] * 150) >> 8);
  put(FB, x + 1, y + 3, (CLOTH[col] * 100) >> 8, (CLOTH[col + 1] * 100) >> 8, (CLOTH[col + 2] * 100) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB;
  FB.set(s.BG);
  // lit line lamps: steady while new, flashing once they have waited three seconds
  for (let j = 0; j < NJ; j++) {
    const t0 = s.lampT[j];
    if (t0 < 0) continue;
    const age = s.tick - t0;
    if (age >= 90 && ((age >> 4) & 1)) continue;
    const x = jx(j % JC), y = jy((j / JC) | 0) - 2;
    glow(FB, x, y, 200, 110, 26);
    put(FB, x, y, 255, 226, 150); put(FB, x + 1, y, 255, 200, 110);
    put(FB, x, y + 1, 255, 190, 96); put(FB, x + 1, y + 1, 240, 160, 70);
  }
  // supervisory lamps on the shelf
  for (let i = 0; i < NP * 2; i++) {
    const x = hx(i >> 1, i & 1);
    if (s.sup[i]) {
      glow(FB, x, 107, 170, 40, 20);
      put(FB, x, 107, 255, 178, 150); put(FB, x + 1, 107, 255, 120, 92);
      put(FB, x, 108, 255, 108, 80); put(FB, x + 1, 108, 214, 72, 50);
    } else {
      put(FB, x, 107, 92, 40, 30); put(FB, x + 1, 107, 70, 30, 22);
      put(FB, x, 108, 58, 24, 18); put(FB, x + 1, 108, 44, 18, 13);
    }
  }
  // each pair's key: back while the operator listens for the number, forward while the called line rings
  for (let p = 0; p < NP; p++) {
    const st = s.st[p];
    const ty = st === 1 || st === 2 ? 111 : st === 3 ? 115 : 113;
    const kx = 3 + p * 5;
    for (let y = ty + 1; y < 117; y++) { put(FB, kx, y, 96, 96, 102); put(FB, kx + 1, y, 62, 62, 68); }
    if (ty === 113) { put(FB, kx, ty, 150, 150, 156); put(FB, kx + 1, ty, 104, 104, 110); }
    else { put(FB, kx, ty, 236, 236, 240); put(FB, kx + 1, ty, 170, 170, 178); }
  }
  // the cords' shadows, then the cords, each pair in its own cloth, the newest call on top
  // because the operator reaches in front of the cords already up
  for (let p = 0; p < NP; p++) {
    let k = p;
    while (k > 0 && s.t0[ORD[k - 1]] > s.t0[p]) { ORD[k] = ORD[k - 1]; k--; }
    ORD[k] = p;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let o = 0; o < NP * 2; o++) {
      const p = ORD[o >> 1], i = p * 2 + (o & 1);
      if (s.u[i] <= 0) continue;
      const j = (i & 1) ? s.pb[p] : s.pa[p];
      if (j < 0) continue;
      const n = cordPoints(s, i, j);
      const col = (p % 6) * 3;
      for (let m = 0; m < n; m++) {
        if (pass === 0) segment(FB, XS[m] + 256, YS[m] + 384, XS[m + 1] + 256, YS[m + 1] + 384, col, i, 1);
        else segment(FB, XS[m], YS[m], XS[m + 1], YS[m + 1], col, i * 3, 0);
      }
    }
  }
  // the plugs: in their jacks or on the way, and the ones still standing in the shelf
  for (let i = 0; i < NP * 2; i++) {
    const p = i >> 1, col = (p % 6) * 3;
    if (s.u[i] > 0) {
      const j = (i & 1) ? s.pb[p] : s.pa[p];
      if (j < 0) continue;
      plugAt(s, i, j, PT);
      plugSprite(FB, (PT[0] + 128) >> 8, (PT[1] + 128) >> 8, col);
    } else {
      plugSprite(FB, hx(p, i & 1), SHELF - 3, col);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
