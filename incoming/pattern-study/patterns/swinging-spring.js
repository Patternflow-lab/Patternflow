// ===== Patternflow pattern =====
// Title:   Swinging Spring
// Family:  swingspring
// Idea:    A glowing bob hangs from the top of the panel on a brass coil spring whose bounce and sideways swing keep handing their energy to each other, so the bob draws a looping, precessing rosette that never closes and a fading ribbon of its last few seconds lets you watch the rosette form.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the elastic pendulum, the swinging spring (Vitt and Gorelik 1933, Lynch 2002, years from memory); the energy pump, the taps, the coil and the drawing original, pattern round 353
// Round:   353
// ===============================
// @matrix 64x128
// @knobs Resonance=-0.6..0.8, Swing=0.5..3, Stretch=-1..1, Drag=0..1
//
// Knob 1: Resonance. How far the spring's bounce is tuned from twice the swing, as the ratio of the two frequencies minus 2, from -0.6 (ratio 1.4) to 0.8 (ratio 2.8): at 0, the opening, it is the exact 2 to 1 where the energy shuttles all the way from up-and-down to sideways and back, so the ribbon is a tangle of looping petals that precess and never close; at -0.6 the bob throws long slow loops and a deep U, and at 0.8 a row of small tall loops that change little.
// Knob 2: Swing. The widest the bob is pumped to swing sideways, as 8 LED a unit: 4 LED at 0.5, 16 at the opening 2, 24 at 3. The pump adds to the swing while it is short of this and leaves it alone once it is not, and the two kinds of energy together are held to what 26 LED of swing is worth, so with Stretch up a wide Swing shares the energy instead of piling on.
// Knob 3: Stretch. How far the spring is pumped to bounce either side of its hanging length, 6 LED at -1, 12 at the opening 0 and 18 at 1 (drawn 2.15 times taller, so the bob climbs from near the middle of the panel to near the bottom edge), and the coil's turns squeeze and open further as it does; with Swing low the rosette goes tall and narrow, with Swing up it spreads.
// Knob 4: Drag. The damping, 0.02 a second at 0 and 0.72 at 1. With little the bob keeps its swing and the ribbon is long (6.4 s); with a lot the pump cannot keep up, the bob settles within about two seconds of each tap, the taps come every 1.5 to 3.6 s instead of every 5 to 12 s, and the ribbon is short (1.8 s), so the picture is a bob bouncing on a nearly straight spring.
//
// The picture. A deep indigo ground a little lighter down a faint plumb line, a brass mount at the top and from it a brass coil of ten turns drawn as slanted strokes: the near wire bright with a highlight, the far wire dim, the pitch opening as the spring stretches and closing as it squeezes. At its end a white-hot amber bob with a soft halo, and behind it the ribbon of the bob's recent positions, amber at the bob, rose in the middle and violet where it fades, joined soft strokes about 2.5 LED wide.
//
// The motion. The bob is a point mass on a Hooke spring in a plane, hung from the pivot at the top: gravity g, spring constant k, rest length L0, hanging length L (40 model units) with g = w0 squared times L (swing 2.4 rad/s) and k = ratio squared times w0 squared, so L0 = L (1 - 1/ratio squared). It is stepped 250 times a second, semi-implicit Euler, in Cartesian coordinates; the stretch r is two Newton steps on the last r. Two energies are watched, the swing's (the sideways speed squared over two plus g (r - y)) and the bounce's (the radial speed squared over two plus k (r - L) squared over two), each against a target set by Swing and Stretch. A pump pushes along the bob's velocity when a kind is short of its target, 0.12 a second, and stops when the two together reach the targets' sum. When a knob moves, the pump runs 13 times faster for about 1.5 s, can brake as well as push, and the older part of the ribbon is wiped, so the picture answers within two seconds. A tap, the bob nudged sideways and along the spring, comes at random, limited by how short of its target each kind is, so energy neither dies nor grows past its target. On open the model has already run 30 s, with a tap 2.5 to 3.5 s before the first frame.
//
// What never repeats. The two modes are nearly resonant, so the path is quasi-periodic and never closes; the taps come at random times with random signs and sizes; and the ribbon only ever shows the last few seconds.
//
// The device twin, swinging-spring.h, draws the same frames: the model is written in the same order of operations (every step rounded to single precision here with Math.fround, no libm in a step), the tables are integer, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const F = Math.fround;
const STEP_US = 4000; // 250 model steps a second
const HS = F(0.004);
const MAXUS = 100000;
const PRE_STEPS = 7500; // 30 s run before the first frame
const SAMPLE = 4; // a ribbon sample every 4 steps, 62.5 a second
const NRIB = 512;
const LIFEMAX = 400; // ribbon samples at Drag 0
const LIFESPAN = 290; // fewer at Drag 1

const W0SQ = F(5.76); // swing frequency 2.4 rad/s, squared
const LP = F(40); // hanging length
const G = F(230.4); // w0 squared times L
const VSC = F(2.15); // the picture is drawn this much taller than wide
const PIVY = 4;
const ALPHA_S = F(0.12);
const ALPHA_F = F(1.6);
const XCAP = F(26); // the widest the swing may reach
const H5 = F(0.5);

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampf = (v, a, b) => (v < a ? a : v > b ? b : v);

// what the cap on the swing is worth in energy
const ECAP = F(G * F(LP - F(Math.sqrt(F(F(LP * LP) - F(XCAP * XCAP))))));
const INVCAP = F(1 / ECAP);

// a soft round brush: weight 0..255 by squared distance, in sixteenths of an LED squared, 64 steps
function makeBrush(rad, core) {
  const t = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const d = Math.sqrt((i + 0.5) / 16);
    let u = (rad - d) / (rad - core);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    t[i] = Math.round(u * u * (3 - 2 * u) * 255);
  }
  return t;
}
const BR_RIB = makeBrush(1.55, 0.5);
const BR_COIL = makeBrush(1.65, 0.5);
const BR_HI = makeBrush(1.05, 0.15);

// the ribbon's colour by age, 0 at the bob to 255 at its end, already dimmed
const RIBC = new Uint8Array(256 * 3);
{
  const KT = [0, 0.3, 0.62, 1];
  const KC = [[255, 206, 92], [248, 108, 100], [186, 62, 178], [92, 48, 200]];
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let k = 0;
    while (k < 2 && u > KT[k + 1]) k++;
    const f = (u - KT[k]) / (KT[k + 1] - KT[k]);
    const m = Math.pow(1 - u, 0.8);
    for (let c = 0; c < 3; c++) RIBC[i * 3 + c] = Math.round((KC[k][c] + (KC[k + 1][c] - KC[k][c]) * f) * m);
  }
}

// the ground by row, and the faint plumb line by column
const BGR = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  const u = y / (H - 1);
  const s = Math.sin(u * Math.PI);
  BGR[y * 3] = Math.round(15 - 4 * u + 3 * s);
  BGR[y * 3 + 1] = Math.round(11 - 2 * u + 2 * s);
  BGR[y * 3 + 2] = Math.round(44 - 6 * u + 8 * s);
}
const PLUMB = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  const d = (x + 0.5 - 32) / 2.8;
  PLUMB[x] = Math.round(15 * Math.exp(-d * d));
}

// the bob: indexed by squared distance in half LED squared, 152 steps
const BOBN = 152;
const DISC = new Uint8Array(BOBN); // body coverage
const DISCC = new Uint8Array(BOBN * 3); // body colour, hot at the middle
const HALO = new Uint8Array(BOBN); // glow
const HLW = new Uint8Array(BOBN); // the highlight
for (let i = 0; i < BOBN; i++) {
  const d = Math.sqrt((i + 0.5) / 2);
  let u = (4.9 - d) / 0.9;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  DISC[i] = Math.round(u * u * (3 - 2 * u) * 255);
  const t = Math.min(1, d / 4.8);
  const e = Math.pow(t, 1.3);
  DISCC[i * 3] = 255;
  DISCC[i * 3 + 1] = Math.round(246 - 72 * e);
  DISCC[i * 3 + 2] = Math.round(206 - 150 * e);
  let h = 1 - d / 8.4;
  h = h < 0 ? 0 : h;
  HALO[i] = Math.round(h * h * 150);
  HLW[i] = Math.round(255 * Math.exp(-(d * d) / 1.3));
}

let fb = new Uint8Array(W * H * 3);

function newState() {
  return {
    ready: false, acc: 0, step: 0, samp: 0,
    x: 0, y: 0, vx: 0, vy: 0, r: LP,
    k: F(23), L0: F(30.7), hk: F(11.5), c: F(0.02), life: LIFEMAX, tapK: F(1), xs: F(16), bs: F(10),
    iEt: F(0.001), iEr: F(0.001), iEs: F(0.001), vtS: F(40), vrS: F(40), pEt: 0, pEr: 0,
    boost: 0, af: 0, tapUs: 0,
    ring: new Int32Array(NRIB * 2), head: 0, count: 0,
  };
}

// a knob in thousandths of its range, as the panel's knob lane gives it
const INV1000 = F(0.001);
function qk(v, lo, hi) {
  const u = F(F(F(v) - lo) / F(hi - lo));
  const n = Math.floor(F(F(u * F(1000)) + H5));
  return n < 0 ? 0 : n > 1000 ? 1000 : n;
}
const kv3 = (n, lo, hi) => F(lo + F(F(hi - lo) * F(n * INV1000)));

// read the knobs, and what follows from them for the model
function prep(st, kv, first) {
  const det = kv3(qk(kv[0], F(-0.6), F(0.8)), F(-0.6), F(0.8));
  const swing = kv3(qk(kv[1], F(0.5), F(3)), F(0.5), F(3));
  const stretch = kv3(qk(kv[2], F(-1), F(1)), F(-1), F(1));
  const drag = kv3(qk(kv[3], F(0), F(1)), F(0), F(1));
  const rho = F(2 + det);
  st.k = F(F(rho * rho) * W0SQ);
  st.hk = F(H5 * st.k);
  st.L0 = F(LP - F(G / st.k));
  st.c = F(F(0.02) + F(F(0.7) * F(drag * drag)));
  st.life = LIFEMAX - Math.floor(F(F(LIFESPAN) * drag));
  st.tapK = F(1 - F(F(0.7) * drag));
  st.xs = F(F(8) * swing);
  st.xs = st.xs < F(4) ? F(4) : st.xs > XCAP ? XCAP : st.xs;
  st.bs = F(F(12) + F(F(6) * stretch));
  let et = F(G * F(LP - F(Math.sqrt(F(F(LP * LP) - F(st.xs * st.xs))))));
  let er = F(F(H5 * st.k) * F(st.bs * st.bs));
  const sum = F(et + er);
  if (sum > ECAP) {
    const s = F(ECAP / sum);
    et = F(et * s);
    er = F(er * s);
  }
  st.iEt = F(1 / et);
  st.iEr = F(1 / er);
  st.iEs = F(1 / F(et + er));
  st.vtS = F(Math.sqrt(F(F(2) * et)));
  st.vrS = F(Math.sqrt(F(F(2) * er)));
  if (first) {
    st.pEt = et;
    st.pEr = er;
  } else {
    const d = F(F(Math.abs(F(et - st.pEt))) + F(Math.abs(F(er - st.pEr))));
    const add = F(F(d * INVCAP) * F(12));
    const b = F(st.boost + add);
    st.boost = b > 1 ? F(1) : b;
    // a knob on the move wipes the older part of the ribbon, so the old shape goes while the new one forms
    const keep = F(1 - F(F(0.6) * (add > 1 ? F(1) : add)));
    const nc = Math.floor(F(F(st.count) * keep));
    st.count = nc < 8 ? 8 : nc;
    st.pEt = et;
    st.pEr = er;
  }
}

// one model step
function step(st) {
  const x = st.x, y = st.y;
  const r2 = F(F(x * x) + F(y * y));
  let r = st.r;
  r = F(H5 * F(r + F(r2 / r)));
  r = F(H5 * F(r + F(r2 / r)));
  st.r = r;
  const ir = F(1 / r);
  const ux = F(x * ir), uy = F(y * ir);
  const vx = st.vx, vy = st.vy;
  const vr = F(F(vx * ux) + F(vy * uy));
  const vtx = F(vx - F(vr * ux)), vty = F(vy - F(vr * uy));
  const vt2 = F(F(vtx * vtx) + F(vty * vty));
  const eth = F(F(H5 * vt2) + F(G * F(r - y)));
  const dr = F(r - LP);
  const erd = F(F(F(vr * vr) * H5) + F(F(st.hk * dr) * dr));
  const ut = F(1 - F(eth * st.iEt));
  const ur = F(1 - F(erd * st.iEr));
  // the pump also stops once the two together are at their targets' sum
  const ue = F(1 - F(F(eth + erd) * st.iEs));
  const gate = ue < 0 ? F(0) : ue > 1 ? F(1) : ue;
  const ag = F(ALPHA_S * gate);
  let at = ut > 0 ? F(ag * ut) : 0;
  let ar = ur > 0 ? F(ag * ur) : 0;
  if (st.af > 0) {
    at = F(at + F(st.af * clampf(ut, F(-1), F(1))));
    ar = F(ar + F(st.af * clampf(ur, F(-1), F(1))));
  }
  const f = F(-F(st.k * F(r - st.L0)));
  const ax = F(F(F(F(f * ux) - F(st.c * vx)) + F(at * vtx)) + F(F(ar * vr) * ux));
  const ay = F(F(F(F(G + F(f * uy)) - F(st.c * vy)) + F(at * vty)) + F(F(ar * vr) * uy));
  st.vx = F(vx + F(ax * HS));
  st.vy = F(vy + F(ay * HS));
  st.x = F(x + F(st.vx * HS));
  st.y = F(y + F(st.vy * HS));

  st.tapUs -= STEP_US;
  if (st.tapUs <= 0) {
    const r1 = rnd32(), r3 = rnd32();
    st.tapUs += Math.floor(F(F(5000000 + (r1 >>> 16) * 107) * st.tapK));
    const mt = F(F(0.6) + F(F(0.4) * F(F(r1 & 0xffff) * F(1 / 65536))));
    const mr = F(F(0.6) + F(F(0.4) * F(F(r3 & 0xffff) * F(1 / 65536))));
    const gt = F(F(F(F(mt * st.vtS) * clampf(ut, 0, 1)) * gate) * F(r1 >>> 31 ? -1 : 1));
    const gr = F(F(F(F(mr * st.vrS) * clampf(ur, 0, 1)) * gate) * F(r3 >>> 31 ? -1 : 1));
    // sideways is the unit vector turned a quarter, up and down is along the spring
    st.vx = F(st.vx + F(F(gt * F(-uy)) + F(gr * ux)));
    st.vy = F(st.vy + F(F(gt * ux) + F(gr * uy)));
  }

  if (++st.step >= SAMPLE) {
    st.step = 0;
    const h = (st.head + 1) & (NRIB - 1);
    st.head = h;
    st.ring[h * 2] = Math.floor(F(F(F(32) + st.x) * F(256)));
    st.ring[h * 2 + 1] = Math.floor(F(F(F(PIVY) + F(VSC * st.y)) * F(256)));
    if (st.count < NRIB) st.count++;
  }
}

function init(st, kv) {
  prep(st, kv, true);
  st.x = F(H5 * st.xs);
  st.y = F(F(Math.sqrt(F(F(LP * LP) - F(st.x * st.x)))) + F(H5 * st.bs));
  st.vx = 0;
  st.vy = 0;
  st.r = F(Math.sqrt(F(F(st.x * st.x) + F(st.y * st.y))));
  const r0 = rnd32();
  st.tapUs = PRE_STEPS * STEP_US - 2500000 - (r0 >>> 16) * 15;
  for (let i = 0; i < PRE_STEPS; i++) {
    if ((i & 15) === 0) {
      const b = i < 2000 ? 1 : i < 3500 ? (3500 - i) / 1500 : 0;
      st.boost = F(b);
      st.af = F(ALPHA_F * st.boost);
    }
    step(st);
  }
  st.boost = 0;
  st.af = 0;
  st.acc = 0;
  st.ready = true;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (!st.ready) init(st, kv);
  else prep(st, kv, false);
  let us = Math.round(dt * 1e6);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  st.boost = F(st.boost - F(us * F(6.6667e-7)));
  if (st.boost < 0) st.boost = 0;
  st.af = F(ALPHA_F * st.boost);
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// a soft brush stamp at (px, py), Q8, keeping the brighter of the ground and the colour
function stampMax(tab, px, py, cr, cg, cb) {
  const ix = px >> 8, iy = py >> 8;
  for (let dy = -1; dy <= 1; dy++) {
    const yy = iy + dy;
    if (yy < 0 || yy >= H) continue;
    const ddy = (yy << 8) + 128 - py;
    const dy2 = ddy * ddy;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = ix + dx;
      if (xx < 0 || xx >= W) continue;
      const ddx = (xx << 8) + 128 - px;
      const idx = (ddx * ddx + dy2) >> 12;
      if (idx >= 64) continue;
      const w = tab[idx];
      if (w === 0) continue;
      const o = (yy * W + xx) * 3;
      const a = (cr * w) >> 8, b = (cg * w) >> 8, c = (cb * w) >> 8;
      if (a > fb[o]) fb[o] = a;
      if (b > fb[o + 1]) fb[o + 1] = b;
      if (c > fb[o + 2]) fb[o + 2] = c;
    }
  }
}

// the same stamp laid over the ground: the colour takes the weight's share
function stampOver(tab, px, py, cr, cg, cb, half) {
  const ix = px >> 8, iy = py >> 8;
  for (let dy = -half; dy <= half; dy++) {
    const yy = iy + dy;
    if (yy < 0 || yy >= H) continue;
    const ddy = (yy << 8) + 128 - py;
    const dy2 = ddy * ddy;
    for (let dx = -half; dx <= half; dx++) {
      const xx = ix + dx;
      if (xx < 0 || xx >= W) continue;
      const ddx = (xx << 8) + 128 - px;
      const idx = (ddx * ddx + dy2) >> 12;
      if (idx >= 64) continue;
      const w = tab[idx];
      if (w === 0) continue;
      const o = (yy * W + xx) * 3;
      fb[o] += ((cr - fb[o]) * w) >> 8;
      fb[o + 1] += ((cg - fb[o + 1]) * w) >> 8;
      fb[o + 2] += ((cb - fb[o + 2]) * w) >> 8;
    }
  }
}

// a stroke from (x0, y0) to (x1, y1), Q8, as stamps about an LED apart
function stroke(tab, x0, y0, x1, y1, cr, cg, cb, over, half) {
  const dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const n = (((ax > ay ? ax : ay) * (over ? 4 : 3)) >> 10) + 1;
  for (let j = 0; j < n; j++) {
    const px = x0 + ((dx * j) / n | 0), py = y0 + ((dy * j) / n | 0);
    if (over) stampOver(tab, px, py, cr, cg, cb, half);
    else stampMax(tab, px, py, cr, cg, cb);
  }
}

const q8 = (v) => Math.floor(F(v * F(256)));

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;

  // ---- the ground
  {
    let o = 0;
    for (let y = 0; y < H; y++) {
      const r = BGR[y * 3], g = BGR[y * 3 + 1], b = BGR[y * 3 + 2];
      for (let x = 0; x < W; x++, o += 3) {
        const p = PLUMB[x];
        fb[o] = r + ((p * 5) >> 3);
        fb[o + 1] = g + ((p * 3) >> 3);
        fb[o + 2] = b + p;
      }
    }
  }

  // ---- the ribbon, oldest first
  {
    const life = st.life;
    const inv = (65536 / life) | 0;
    let n = life - 1 < st.count - 1 ? life - 1 : st.count - 1;
    for (; n >= 1; n--) {
      const a = (st.head - n) & (NRIB - 1), b = (a + 1) & (NRIB - 1);
      const t = (n * inv) >> 8;
      const i3 = (t > 255 ? 255 : t) * 3;
      stroke(BR_RIB, st.ring[a * 2], st.ring[a * 2 + 1], st.ring[b * 2], st.ring[b * 2 + 1], RIBC[i3], RIBC[i3 + 1], RIBC[i3 + 2], 0, 0);
    }
  }

  // ---- the spring: from the pivot to the bob
  const bxf = F(F(32) + st.x), byf = F(F(PIVY) + F(VSC * st.y));
  const bx = q8(bxf), by = q8(byf);
  {
    const ax = F(bxf - F(32)), ay = F(byf - F(PIVY));
    const ls = F(Math.sqrt(F(F(ax * ax) + F(ay * ay))));
    const il = F(1 / ls);
    const tx = F(ax * il), ty = F(ay * il); // along the spring
    const s0 = F(4), s1 = F(ls - F(5.4));
    const ds = F(F(s1 - s0) * F(1 / 20));
    const wv = F(3.3);
    const px = new Int32Array(21), py = new Int32Array(21);
    for (let j = 0; j <= 20; j++) {
      const s = F(s0 + F(ds * F(j)));
      const side = j === 0 || j === 20 ? F(0) : j & 1 ? wv : F(-wv);
      px[j] = q8(F(F(32) + F(F(tx * s) + F(F(-ty) * side))));
      py[j] = q8(F(F(PIVY) + F(F(ty * s) + F(tx * side))));
    }
    // the far wire first, dim
    for (let j = 1; j < 20; j += 2) stroke(BR_COIL, px[j], py[j], px[j + 1], py[j + 1], 128, 88, 30, 1, 2);
    // the leads and the near wire
    stroke(BR_COIL, 32 * 256, 3 * 256, px[0], py[0], 214, 160, 50, 1, 2);
    stroke(BR_COIL, px[20], py[20], bx - (F(tx * F(1100)) | 0), by - (F(ty * F(1100)) | 0), 214, 160, 50, 1, 2);
    for (let j = 0; j < 20; j += 2) {
      stroke(BR_COIL, px[j], py[j], px[j + 1], py[j + 1], 226, 170, 52, 1, 2);
      stroke(BR_HI, px[j] - 150, py[j] - 150, px[j + 1] - 150, py[j + 1] - 150, 255, 232, 150, 1, 1);
    }
    // the mount
    for (let x = 27; x <= 37; x++) stampOver(BR_COIL, x * 256, 1 * 256 + 128, 196, 146, 48, 2);
    stampOver(BR_HI, 32 * 256, 1 * 256 + 64, 255, 226, 140, 1);
  }

  // ---- the bob: halo, body, highlight
  {
    const ix = bx >> 8, iy = by >> 8;
    const hx = bx - 400, hy = by - 450;
    for (let yy = iy - 9; yy <= iy + 9; yy++) {
      if (yy < 0 || yy >= H) continue;
      const ddy = (yy << 8) + 128 - by;
      const hdy = (yy << 8) + 128 - hy;
      for (let xx = ix - 9; xx <= ix + 9; xx++) {
        if (xx < 0 || xx >= W) continue;
        const ddx = (xx << 8) + 128 - bx;
        const idx = (ddx * ddx + ddy * ddy) >> 15;
        if (idx >= BOBN) continue;
        const o = (yy * W + xx) * 3;
        const hl = HALO[idx];
        let r = fb[o] + ((hl * 255) >> 8), g = fb[o + 1] + ((hl * 150) >> 8), b = fb[o + 2] + ((hl * 44) >> 8);
        const dc = DISC[idx];
        if (dc > 0) {
          r += ((DISCC[idx * 3] - r) * dc) >> 8;
          g += ((DISCC[idx * 3 + 1] - g) * dc) >> 8;
          b += ((DISCC[idx * 3 + 2] - b) * dc) >> 8;
          const hddx = (xx << 8) + 128 - hx;
          const hi = (hddx * hddx + hdy * hdy) >> 15;
          if (hi < BOBN) {
            const w = (HLW[hi] * dc) >> 8;
            r += ((255 - r) * w) >> 8;
            g += ((255 - g) * w) >> 8;
            b += ((248 - b) * w) >> 8;
          }
        }
        fb[o] = r > 255 ? 255 : r;
        fb[o + 1] = g > 255 ? 255 : g;
        fb[o + 2] = b > 255 ? 255 : b;
      }
    }
  }

  let p = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
}
