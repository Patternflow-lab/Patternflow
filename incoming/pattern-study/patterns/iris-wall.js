// ===== Patternflow pattern =====
// Title:   Iris Wall
// Family:  iriswall
// Idea:    A wall of iris diaphragms stands against the sky, and each iris narrows where the light it lets through is too strong and widens where it is too weak, so the light coming in stays even and the clouds drifting behind show only as the size of the holes, while the sun breaking out of a cloud pinches the irises round it shut and throws a star of spikes through the one it sits behind.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 543; every iris is a feedback loop that holds the light it passes, its open area times the sky behind it, at one set point, the way an adaptive facade's light-sensing shutters do
// Round:   543
// ===============================
// @matrix 64x128
// @knobs Squint=-1..1, Blades=0..4, Lag=-1..1, Sky=-1..1
//
// Knob 1: Squint. Which way and how hard each iris answers the light. At -1 every iris opens to the light instead, so the white cloud tops and the sun blaze through wide holes while blue sky and grey shrink to pinholes; at the opening, 0, each one closes against bright sky and opens in shade and settles calmly; at 1 the irises overcorrect and hunt, pulsing open and shut in patches.
// Knob 2: Blades. How many blades each iris has: three, four, six at the opening, eight, twelve. The holes go from triangles to near circles, and the sun's star has as many spikes as the hole has sides, twice as many when they are odd.
// Knob 3: Lag. How slowly an iris feels the light and how slowly its motor turns. At -1 the holes follow the clouds edge for edge; at the opening they trail them by a moment; at 1 they lag far behind and swing past where they should stop, so the wall carries a wake of the clouds that have already gone.
// Knob 4: Sky. The weather behind the wall. At -1 a clear deep blue with a few small bright clouds, and blue is darker than cloud, so nearly every hole stands wide open; at the opening, 0.06, broken cumulus; at 1 a low grey overcast with darker rolls in it, the holes wide open, and only now and then a bright gap.
//
// The picture. The wall is seen square on from inside, a dark graphite plate with thirty-two large irises in a grid and twenty-one small ones between them, each in a brass ring. Through every hole the sky behind shows: a blue that pales toward the bottom, clouds that drift across it lit white on their thin edges and grey in their cores, and the sun on a slow looping path that keeps it on the wall. The blades are brushed brass, each shaded from its trailing edge to its leading one so an iris reads as a pinwheel, and the hole turns a little as it opens. Light from the sky catches the inner edge of the blades.
//
// The loop. Each iris measures the light it passes, the sky's brightness at its centre times its open area, through two smoothing stages, and turns its motor by the gap between that and its set point, which differs a little from iris to iris. With Squint below the middle it also turns toward the outside brightness itself. The motor has a top speed. Now and then one iris sticks for a few seconds and then snaps to where it should be.
//
// Time. Three layers of cloud, 64, 32 and 16 LEDs across, drift at 1.6, 4.5 and 7.8 LEDs a second in directions a few degrees apart, the small low ones fastest, so the clouds change shape as they go, and the wind slowly veers. The cloud cover breathes on 98- and 153-second swells, the sun loops over the wall on 215- and 134-second paths, and the light goes golden for part of a 537-second swing. The first update runs fifteen seconds of the loop so the wall opens settled.
//
// The device twin, iris-wall.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // the loops run 30 times a second
const WARM = 450; // ticks run before the first frame
const NBL = [3, 4, 6, 8, 12];
// the irises: 4 x 8 large ones on a 16-LED grid and 3 x 7 small ones between them
const NI = 53;
// Q4 LEDs: housing, outer edge of the brass ring, widest and narrowest inradius of the hole
const BIG = { B: 16, RH: 112, RO: 127, RMAX: 102, RMIN: 18 };
const SML = { B: 8, RH: 46, RO: 60, RMAX: 41, RMIN: 11 };
const S0 = 450; // the passed light every iris holds, Q12 of a full hole on a white cloud
const L0 = 150; // Squint below the middle: brighter than this opens, Q8
const CURL = 10; // how far a blade's edge swings round between the hole and the housing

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
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// smoothstep in Q8
const SM = new Int32Array(256);
for (let i = 0; i < 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// the sun's glow in the sky by squared distance in LEDs, Q8
const HALO = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) HALO[i] = Math.max(0, idiv(12000, 40 + i) - 11);
// the sun as an iris's sensor feels it, Q8
const SUNS = new Int32Array(401);
for (let i = 0; i <= 400; i++) SUNS[i] = Math.max(0, idiv(30000, 30 + i * 3) - 25);
// how fast the sensor follows: 4096 x (one tick over its time constant), from 0.04 s at Lag -1 to 1.2 s at 1
const ALPHA = new Int32Array(513);
{
  let v = 3413 * 65536;
  for (let i = 0; i <= 512; i++) { ALPHA[i] = Math.max(24, v >> 16); v = Math.floor((v * 65103) / 65536); }
}
// a blade's shade across its width, 0 at its trailing edge: a dark seam, then a rise to the leading edge
const BLADE = new Int32Array(1024);
for (let f = 0; f < 1024; f++) BLADE[f] = f < 60 ? 16 : 44 + ((f * 110) >> 10);
// blued steel for the blades and brass for the rings, by shade
const STEEL = new Uint8Array(256 * 3), BRASS = new Uint8Array(256 * 3);
for (let t = 0; t < 256; t++) {
  STEEL[t * 3] = (t * 196) >> 8;
  STEEL[t * 3 + 1] = (t * 212) >> 8;
  STEEL[t * 3 + 2] = t;
  BRASS[t * 3] = (t * 240) >> 8;
  BRASS[t * 3 + 1] = (t * 176) >> 8;
  BRASS[t * 3 + 2] = (((t * t) >> 8) * 60) >> 8;
}

// per-LED offsets inside an iris's box: distance in Q4 LEDs, angle in 1024ths, how dark a blade is there,
// and on each row of the box the run of LEDs inside the ring
function offsets(B, RH) {
  const R = new Int32Array(B * B), A = new Int32Array(B * B), S = new Int32Array(B * B);
  const X0 = new Int32Array(B), X1 = new Int32Array(B);
  for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
    const dx = 2 * bx + 1 - B, dy = 2 * by + 1 - B; // half LEDs
    R[by * B + bx] = isqrt((dx * dx + dy * dy) * 64);
    let best = 0, bv = -2147483647;
    for (let a = 0; a < 1024; a++) { const d = dx * cosq(a) + dy * sinq(a); if (d > bv) { bv = d; best = a; } }
    A[by * B + bx] = best;
    S[by * B + bx] = 300 - idiv(R[by * B + bx] * 100, RH);
  }
  for (let by = 0; by < B; by++) {
    let a = B, b = 0;
    for (let bx = 0; bx < B; bx++) if (R[by * B + bx] < RH) { if (bx < a) a = bx; b = bx + 1; }
    X0[by] = a; X1[by] = a < b ? b : a;
  }
  return { R, A, S, X0, X1 };
}
const OB = offsets(16, BIG.RH), OS = offsets(8, SML.RH);
// the hole's edge in each blade's span, by angle across the span, for the blade count drawn last
const RCN = new Int32Array(1024);
let rcn = 0;
// the rim's light from the upper left by angle
const RIM = new Int32Array(1024);
for (let a = 0; a < 1024; a++) RIM[a] = 120 + ((-sinq(a + 128) * 100) >> 14);

function newState() {
  const s = {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, nb: 6,
    PERM: new Uint8Array(256),
    cx: new Int32Array(NI), cy: new Int32Array(NI), big: new Uint8Array(NI),
    o: new Int32Array(NI), m1: new Int32Array(NI), m2: new Int32Array(NI), l1: new Int32Array(NI), l2: new Int32Array(NI),
    sp: new Int32Array(NI), rot: new Int32Array(NI), jam: new Int32Array(NI), snap: new Int32Array(NI),
    skr: new Int32Array(NI), skg: new Int32Array(NI), skb: new Int32Array(NI),
    jamT: 0,
    // the clouds' three layers, Q16 LEDs, and the slow phases, Q20 of 1024ths
    ox1: 0, oy1: 0, ox2: 0, oy2: 0, ox3: 0, oy3: 0,
    aW: 0, aC1: 0, aC2: 0, aX: 0, aY: 0, aG: 0,
    // this frame's sky
    thr: 150, cg: 700, cdark: 150, gold: 0, sx: 0, sy: 0, sv: 0,
    GR: new Int32Array(17 * 33), GG: new Int32Array(17 * 33), GB: new Int32Array(17 * 33),
    VR: new Int32Array(H * 17), VG: new Int32Array(H * 17), VB: new Int32Array(H * 17),
    BG: new Uint8Array(NPX * 3), FB: new Uint8Array(NPX * 3),
  };
  let k = 0;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { s.cx[k] = 8 + 16 * i; s.cy[k] = 8 + 16 * j; s.big[k] = 1; k++; }
  for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) { s.cx[k] = 16 + 16 * i; s.cy[k] = 16 + 16 * j; s.big[k] = 0; k++; }
  background(s);
  return s;
}

// the graphite plate, lit a little from the room below and to the left, and the brass rings on it
function background(s) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const l = 12 + ((y * 8) >> 7) + (((64 - x) * 4) >> 6);
    s.BG[q] = l; s.BG[q + 1] = l + 2; s.BG[q + 2] = l + 7;
  }
  for (let i = 0; i < NI; i++) {
    const T = s.big[i] ? BIG : SML, O = s.big[i] ? OB : OS;
    const B = T.B, x0 = s.cx[i] - (B >> 1), y0 = s.cy[i] - (B >> 1);
    for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
      const x = x0 + bx, y = y0 + by, e = by * B + bx;
      if (x < 0 || y < 0 || x >= W || y >= H || O.R[e] < T.RH || O.R[e] >= T.RO) continue;
      const q = (y * W + x) * 3, t = RIM[O.A[e]];
      s.BG[q] = BRASS[t * 3]; s.BG[q + 1] = BRASS[t * 3 + 1]; s.BG[q + 2] = BRASS[t * 3 + 2];
    }
  }
}

// one layer of value noise at a point in Q8 LEDs, the lattice 2^sh LEDs apart
function layer(s, X, Y, sh) {
  const P = s.PERM;
  const gx = X >> (8 + sh), gy = Y >> (8 + sh);
  const fx = SM[(X >> sh) & 255], fy = SM[(Y >> sh) & 255];
  const i0 = gx & 255, i1 = (gx + 1) & 255, j0 = gy & 255, j1 = (gy + 1) & 255;
  const a = P[(P[i0] + j0) & 255], b = P[(P[i1] + j0) & 255], c = P[(P[i0] + j1) & 255], d = P[(P[i1] + j1) & 255];
  const ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}

// how far the cloud stands above the clear-sky line at a point in LEDs, below 0 for clear sky
function cover(s, x, y) {
  const n1 = layer(s, (x << 8) + (s.ox1 >> 8), (y << 8) + (s.oy1 >> 8), 6);
  const n2 = layer(s, (x << 8) + (s.ox2 >> 8), (y << 8) + (s.oy2 >> 8), 5);
  const n3 = layer(s, (x << 8) + (s.ox3 >> 8), (y << 8) + (s.oy3 >> 8), 4);
  return ((n1 * 96 + n2 * 112 + n3 * 48) >> 8) - s.thr;
}

let SR = 0, SG = 0, SB = 0;
// the sky at a point in LEDs, into SR, SG, SB
function sky(s, x, y) {
  const g = s.gold;
  const yy = clamp(y, 0, 127);
  // blue that pales toward the bottom, and the golden hour's violet over orange
  let br = 22 + ((yy * 60) >> 7), bg = 66 + ((yy * 70) >> 7), bb = 190 + ((yy * 36) >> 7);
  br += ((110 + ((yy * 140) >> 7) - br) * g) >> 8;
  bg += ((56 + ((yy * 96) >> 7) - bg) * g) >> 8;
  bb += ((150 - ((yy * 96) >> 7) - bb) * g) >> 8;
  const e = cover(s, x, y);
  if (e > 0) {
    const c = clamp((e * s.cg) >> 8, 0, 255);
    const t = (clamp((e - 22) * 5, 0, 255) * s.cdark) >> 8;
    const lr = 236 + ((255 - 236) * g >> 8), lg = 238 - ((238 - 196) * g >> 8), lb = 244 - ((244 - 112) * g >> 8);
    const cr = 104 - (t >> 2) + ((g * 36) >> 8), cgg = 112 - (t >> 2) - ((g * 16) >> 8), cb = 134 - (t >> 3) - ((g * 44) >> 8);
    const kr = lr + (((cr - lr) * t) >> 8), kg = lg + (((cgg - lg) * t) >> 8), kb = lb + (((cb - lb) * t) >> 8);
    const a = c < 128 ? c * 2 : 255;
    br += ((kr - br) * a) >> 8; bg += ((kg - bg) * a) >> 8; bb += ((kb - bb) * a) >> 8;
  }
  // the sun's glow
  const dx = (x << 4) - (s.sx >> 4), dy = (y << 4) - (s.sy >> 4);
  const d2 = (dx * dx + dy * dy) >> 8;
  if (d2 < 1024) {
    const h = (HALO[d2] * s.sv) >> 8;
    br += h; bg += (h * 236) >> 8; bb += (h * 200) >> 8;
  }
  SR = br; SG = bg; SB = bb;
}

// the knobs and slow phases into this moment's weather
function weather(s) {
  const k4 = s.k4;
  s.thr = 120 - ((k4 * 56) >> 8) + ((sinq(s.aC1 >> 20) * 16 + sinq(s.aC2 >> 20) * 11) >> 14);
  s.cg = 1000 - ((k4 * 300) >> 8);
  s.cdark = 150 + ((k4 * 70) >> 8);
  const gs = sinq(s.aG >> 20);
  s.gold = gs > 0 ? (gs * gs) >> 20 : 0;
  s.sx = (32 << 8) + ((sinq(s.aX >> 20) * 24) >> 6);
  s.sy = (64 << 8) + ((sinq(s.aY >> 20) * 54) >> 6);
  const sc = clamp((cover(s, s.sx >> 8, s.sy >> 8) * s.cg) >> 8, 0, 255);
  s.sv = 255 - ((sc * 235) >> 8);
}

// clouds and phases forward by us microseconds
function drift(s, us) {
  const k4 = s.k4;
  const wa = 300 + ((sinq(s.aW >> 20) * 70) >> 14);
  const sp = 256 + (k4 > 0 ? k4 : 0); // stormier, faster
  const v1 = (110 * sp) >> 8, v2 = (300 * sp) >> 8, v3 = (520 * sp) >> 8; // LEDs a second x 67
  s.ox1 = (s.ox1 + ((us * ((v1 * cosq(wa)) >> 14)) >> 10)) & 1073741823;
  s.oy1 = (s.oy1 + ((us * ((v1 * sinq(wa)) >> 14)) >> 10)) & 1073741823;
  s.ox2 = (s.ox2 + ((us * ((v2 * cosq(wa + 18)) >> 14)) >> 10)) & 536870911;
  s.oy2 = (s.oy2 + ((us * ((v2 * sinq(wa + 18)) >> 14)) >> 10)) & 536870911;
  s.ox3 = (s.ox3 + ((us * ((v3 * cosq(wa - 24)) >> 14)) >> 10)) & 268435455;
  s.oy3 = (s.oy3 + ((us * ((v3 * sinq(wa - 24)) >> 14)) >> 10)) & 268435455;
  s.aW = (s.aW + us) & 1073741823;
  s.aC1 = (s.aC1 + us * 11) & 1073741823;
  s.aC2 = (s.aC2 + us * 7) & 1073741823;
  s.aX = (s.aX + us * 5) & 1073741823;
  s.aY = (s.aY + us * 8) & 1073741823;
  s.aG = (s.aG + us * 2) & 1073741823;
}

// one step of every iris's loop
function tick(s) {
  drift(s, TICK);
  weather(s);
  const k1 = s.k1;
  const gfb = k1 >= 0 ? 256 + k1 * 6 : 256 + k1;
  const gff = k1 < 0 ? -k1 * 3 : 0;
  const al = ALPHA[s.k3 + 256];
  const rate = 215 - ((s.k3 * 125) >> 8);
  for (let i = 0; i < NI; i++) {
    const T = s.big[i] ? BIG : SML;
    sky(s, s.cx[i], s.cy[i]);
    s.skr[i] = SR; s.skg[i] = SG; s.skb[i] = SB;
    let L = (SR * 77 + SG * 150 + SB * 29) >> 8;
    const dx = (s.cx[i] << 4) - (s.sx >> 4), dy = (s.cy[i] << 4) - (s.sy >> 4);
    const d2 = (dx * dx + dy * dy) >> 8;
    if (d2 <= 400) L += (SUNS[d2] * s.sv) >> 8;
    // the light it passes: the sky times the hole's area against the widest hole
    const ri = T.RMIN + (((T.RMAX - T.RMIN) * s.o[i]) >> 12);
    const rn = idiv(ri * 4096, T.RMAX);
    const P = (((L * rn) >> 8) * rn) >> 12;
    s.m1[i] += ((P - s.m1[i]) * al) >> 12;
    s.m2[i] += ((s.m1[i] - s.m2[i]) * al) >> 12;
    s.l1[i] += ((L - s.l1[i]) * al) >> 12;
    s.l2[i] += ((s.l1[i] - s.l2[i]) * al) >> 12;
    if (s.jam[i] > 0) { s.jam[i]--; if (!s.jam[i]) s.snap[i] = 20; continue; }
    let d = ((gfb * (s.sp[i] - s.m2[i])) >> 10) + ((gff * (s.l2[i] - L0)) >> 8);
    const r = s.snap[i] > 0 ? rate * 4 : rate;
    if (s.snap[i] > 0) s.snap[i]--;
    d = clamp(d, -r, r);
    s.o[i] = clamp(s.o[i] + d, 0, 4096);
  }
  // now and then one iris sticks
  if (--s.jamT <= 0) {
    const i = rndi(NI);
    s.jam[i] = 90 + rndi(150);
    s.jamT = 300 + rndi(400);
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
  s.nb = NBL[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.init = 1;
    const P = s.PERM;
    for (let i = 0; i < 256; i++) P[i] = i;
    for (let i = 255; i > 0; i--) { const j = rndi(i + 1); const t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < NI; i++) {
      s.sp[i] = S0 + (((rndi(121) - 60) * S0) >> 9);
      s.rot[i] = rndi(1024);
      s.o[i] = 2048;
      s.m1[i] = s.m2[i] = S0;
      s.l1[i] = s.l2[i] = L0;
    }
    s.jamT = 120 + rndi(300);
    // the sun starts high on the wall and to the right, coming out from behind a cloud
    s.aX = 66 << 20; s.aY = 799 << 20; s.aG = 700 << 20; s.aW = 100 << 20;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// the sky on a grid four LEDs apart, from the latest tick, and down each of its columns to every LED row
function skyGrid(s) {
  const GR = s.GR, GG = s.GG, GB = s.GB;
  let g = 0;
  for (let gy = 0; gy < 33; gy++) for (let gx = 0; gx < 17; gx++) {
    sky(s, gx * 4, gy * 4);
    GR[g] = SR; GG[g] = SG; GB[g] = SB; g++;
  }
  let v = 0;
  for (let y = 0; y < H; y++) {
    const f = ((2 * y + 1) & 7) * 32, g0 = ((2 * y + 1) >> 3) * 17;
    for (let gx = 0; gx < 17; gx++, v++) {
      const a = g0 + gx, b = a + 17;
      s.VR[v] = GR[a] + (((GR[b] - GR[a]) * f) >> 8);
      s.VG[v] = GG[a] + (((GG[b] - GG[a]) * f) >> 8);
      s.VB[v] = GB[a] + (((GB[b] - GB[a]) * f) >> 8);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB, BG = s.BG, VR = s.VR, VG = s.VG, VB = s.VB;
  for (let i = 0; i < NPX * 3; i++) FB[i] = BG[i];
  skyGrid(s);
  const n = s.nb;
  const tw = idiv(512, n);
  if (rcn !== n) { rcn = n; for (let u = 0; u < 1024; u++) RCN[u] = cosq(idiv(u - 512, n)); }
  for (let i = 0; i < NI; i++) {
    const T = s.big[i] ? BIG : SML, O = s.big[i] ? OB : OS;
    const B = T.B, hb = B >> 1;
    const ri = T.RMIN + (((T.RMAX - T.RMIN) * s.o[i]) >> 12);
    const th = s.rot[i] + ((s.o[i] * tw) >> 12);
    const x0 = s.cx[i] - hb, y0 = s.cy[i] - hb;
    // every box lies inside the panel; the ring and the plate round it were drawn at load
    for (let by = 0; by < B; by++) {
      const y = y0 + by;
      const vy = y * 17;
      for (let bx = O.X0[by], bx1 = O.X1[by]; bx < bx1; bx++) {
        const x = x0 + bx;
        const e = by * B + bx;
        const rq = O.R[e];
        const q = (y * W + x) * 3;
        const a = O.A[e];
        const an = (a - th) * n;
        const rc = (rq * RCN[an & 1023]) >> 14;
        // how much of the LED the hole covers, over one LED of edge
        const cov = clamp((ri - rc + 8) << 4, 0, 256);
        let r = 0, g = 0, b = 0;
        if (cov < 256) {
          // a blade: its shade across its width, darker toward the housing, lit along the hole's edge
          const t = (BLADE[(an + (rq - ri) * CURL) & 1023] * O.S[e]) >> 8;
          r = STEEL[t * 3]; g = STEEL[t * 3 + 1]; b = STEEL[t * 3 + 2];
          const ed = rc - ri;
          if (ed < 24) {
            const k = (24 - ed) + ((24 - ed) >> 2); // up to 30 of 256
            r += (s.skr[i] * k) >> 8; g += (s.skg[i] * k) >> 8; b += (s.skb[i] * k) >> 8;
          }
        }
        if (cov > 0) {
          // the sky through the hole
          const fx = ((2 * x + 1) & 7) * 32, v0 = vy + ((2 * x + 1) >> 3);
          const kr = VR[v0] + (((VR[v0 + 1] - VR[v0]) * fx) >> 8);
          const kg = VG[v0] + (((VG[v0 + 1] - VG[v0]) * fx) >> 8);
          const kb = VB[v0] + (((VB[v0 + 1] - VB[v0]) * fx) >> 8);
          r += ((kr - r) * cov) >> 8; g += ((kg - g) * cov) >> 8; b += ((kb - b) * cov) >> 8;
        }
        // every later add is light, so the frame saturates at 255 as it goes
        FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // the iris the sun sits behind: the nearest whose housing it is inside
  let sunI = -1, sd2 = 0;
  for (let i = 0; i < NI; i++) {
    const T = s.big[i] ? BIG : SML;
    const dx = (s.cx[i] << 4) - (s.sx >> 4), dy = (s.cy[i] << 4) - (s.sy >> 4);
    const d2 = dx * dx + dy * dy; // Q4 LEDs squared
    if (d2 < T.RH * T.RH && (sunI < 0 || d2 < sd2)) { sunI = i; sd2 = d2; }
  }
  // its disc and star in the hole, full while the sun is inside the hole and fading toward the ring
  if (sunI >= 0 && s.sv > 0) {
    const T = s.big[sunI] ? BIG : SML;
    const ri = T.RMIN + (((T.RMAX - T.RMIN) * s.o[sunI]) >> 12);
    const th = s.rot[sunI] + ((s.o[sunI] * tw) >> 12);
    const rh2 = T.RH * T.RH, r2 = ri * ri;
    const wv = sd2 <= r2 ? 256 : idiv((rh2 - sd2) * 256, rh2 - r2);
    const I0 = (((s.sv * 230) >> 8) * wv) >> 8;
    const spikes = n & 1 ? n * 2 : n;
    const len = 2 + (((4 + ((s.sv * 14) >> 8) + (((T.RMAX - ri) * 6) >> 6)) * wv) >> 8);
    const step = idiv(1024, spikes);
    const ox = s.cx[sunI] << 8, oy = s.cy[sunI] << 8; // the hole's centre, Q8
    for (let k = 0; k < spikes; k++) {
      // perpendicular to the sides of the hole
      const ang = th + idiv(512, n) + k * step;
      const cx = cosq(ang), sy = sinq(ang);
      for (let t = 1; t < len; t++) {
        const px = ox + ((cx * t) >> 6), py = oy + ((sy * t) >> 6); // Q8
        const ix = px >> 8, iy = py >> 8, fx = px & 255, fy = py & 255;
        const amp = (I0 * (len - t)) / len | 0;
        splat(FB, ix, iy, (amp * (256 - fx) * (256 - fy)) >> 16);
        splat(FB, ix + 1, iy, (amp * fx * (256 - fy)) >> 16);
        splat(FB, ix, iy + 1, (amp * (256 - fx) * fy) >> 16);
        splat(FB, ix + 1, iy + 1, (amp * fx * fy) >> 16);
      }
    }
    const cxi = s.cx[sunI], cyi = s.cy[sunI];
    for (let y = cyi - 2; y < cyi + 2; y++) for (let x = cxi - 2; x < cxi + 2; x++) {
      const dx = (x << 4) + 8 - (cxi << 4), dy = (y << 4) + 8 - (cyi << 4);
      const d2 = dx * dx + dy * dy; // Q4 LEDs squared
      if (d2 < 900) splat(FB, x, y, (I0 * (900 - d2)) / 900 | 0);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}

function splat(FB, x, y, v) {
  if (x < 0 || y < 0 || x >= W || y >= H || v <= 0) return;
  const q = (y * W + x) * 3;
  const r = FB[q] + v, g = FB[q + 1] + ((v * 244) >> 8), b = FB[q + 2] + ((v * 214) >> 8);
  FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = b > 255 ? 255 : b;
}
