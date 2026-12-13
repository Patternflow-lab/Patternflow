// ===== Patternflow pattern =====
// Title:   Phantom Jets
// Family:  contrejour
// Idea:    An icy moon with the Sun just behind it is a black disc with a hair of light on one edge, and from four parallel fissures across its south pole ice grains are thrown up that shine only by the sunlight they scatter forward: most of them climb and fall back in arcs, the fastest and smallest leave as a blue haze, the curtains of grain along each fissure turn into sharp jets whenever you see them edge-on, and the moon's tides open the fissures wider and narrower as it goes round.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 453; the south-polar plume of Enceladus that Cassini found in 2005 and saw backlit at high phase, the tiger-stripe fissures, the curtain eruptions that Joseph Spitale and colleagues (2015) showed can look like discrete jets where a curtain is seen edge-on, the plume's brightening toward the far point of the orbit that Matthew Hedman and colleagues (2013) measured, and forward scattering by micron grains whose lobe narrows as the grain grows, all from memory
// Round:   453
// ===============================
// @matrix 64x128
// @knobs Curtain=-1..1, Launch=0..4, Phase=-1..1, Tilt=-1..1
//
// Knob 1: Curtain. How the fissures erupt: at -1 from a score of separate vents, each a narrow jet with its own lean; at 0 half from vents and half as sheets along the fissures; at 1 as four continuous curtains, which look like fans from the side and like bright jets where you see them edge-on.
// Knob 2: Launch. How fast the grains leave the vents against the moon's escape speed: at 0 they rise a few LEDs and drop back in a low dome; at 2 the big grains arc back from twenty LEDs up while the smallest climb out of the top; at 4 most escape in a tall column.
// Knob 3: Phase. How far the Sun stands from straight behind the moon: at -1 one degree, a thread of a rim and big grains blazing white; at 0 twelve degrees; at 1 forty-five, a thick crescent on the moon and only the fine grains still shining, a dim blue plume.
// Knob 4: Tilt. How far the south pole leans toward you: at -1 forty degrees away, so the plume rises from behind the limb; at 0 it stands on the limb; at 1 forty degrees toward you, so the fissures face you in the moon's shadow and the plume shows only where it climbs past the edge.

const W = 64;
const H = 128;
const NPIX = W * H;
const HW = W >> 1;
const HH = H >> 1;
const N = 3200; // ice grains
const TICK = 33333; // microseconds a step
const WARM = 420; // steps run before the first frame: 14 s, so the arcs are full
const PH = 1048576; // a phase turn
const CX = 32 << 8; // the moon's centre on the panel, in 256ths of an LED
const CY = 103 << 8;
const RL = 18; // its radius in LEDs
const R2Q12 = (RL * RL) << 12; // its radius squared in 4096ths of an LED squared
const R6SQ = (RL * 64) * (RL * 64); // and in 64ths of an LED, squared
// positions are in the moon's frame in 65536ths of an LED, y along the south pole, x along the fissures;
// velocities are 65536ths of an LED a step
const VESC = 43690; // the escape speed, two thirds of an LED a step
const JN = 10; // vents
const FREE = 0;
const LIVE = 1;
const FADE = 218; // the exposure keeps 218/256 of its light a step, so a grain trails about seven steps

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sinP = (p) => SIN[(p >> 8) & 4095];
const cosP = (p) => SIN[((p >> 8) + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the moon's pull a step, GM / r^3 in Q24, by r^2 in bins of 4 LEDs squared; GM is 4 LEDs cubed a step squared,
// so the escape speed from the surface 18 LEDs out is two thirds of an LED a step
const KT = new Int32Array(4098);
for (let i = 0; i < 4098; i++) {
  const j = Math.max(81, i);
  KT[i] = Math.floor(2147483648 / (j * isqrt(j << 16)));
}
// the height of the surface over the polar plane, sqrt(1 - q) in Q12 for q in 4096ths, up to a quarter
const YT = new Int32Array(1025);
for (let q = 0; q <= 1024; q++) YT[q] = isqrt((4096 - q) << 12);
// 1 / |d| in Q12 for |d|^2 from 0.5 to 2.0, in steps of 8 4096ths
const ISQ = new Int32Array(769);
for (let k = 0; k <= 768; k++) ISQ[k] = Math.floor(16777216 / isqrt((2048 + 8 * k) << 12));
// e^(-i / 32) in Q12
const EXPT = new Int32Array(256);
{
  let e = 4096;
  for (let i = 0; i < 256; i++) {
    EXPT[i] = e;
    e = (e * 3970) >> 12;
  }
}
// grains in eight sizes, smallest first: their colour in sunlight, their brightness, and how fast their forward
// lobe falls off away from the Sun (the lobe of a micron grain is some thirty degrees wide, of a ten-micron one eight)
const GR = [150, 165, 182, 200, 218, 235, 248, 255];
const GG = [182, 196, 208, 220, 228, 234, 238, 240];
const GB = [255, 252, 246, 238, 230, 222, 214, 205];
const GW = [8, 10, 12, 34, 40, 46, 52, 58];
const GD = [40, 52, 68, 104, 136, 172, 212, 256];
// light to the LED, 0..4095 to 0..205, straight at first and bending over so a dense curtain does not clip
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((i * 205 * 4396) / (4096 * (i + 300)));

// the rim: the LEDs within six of the limb inside and two outside, with their distance from the centre in 256ths
// and four sub-samples each of how far the surface faces away from you (the z of its normal, Q14)
const RIMI = [];
const RIMX = [];
const RIMY = [];
const RIMD = [];
const RIMZ = [];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x * 256 + 128 - CX;
    const dy = CY - (y * 256 + 128);
    const d = isqrt(dx * dx + dy * dy);
    if (d < (RL - 6) * 256 || d > (RL + 2) * 256) continue;
    RIMI.push(y * W + x);
    RIMX.push(dx);
    RIMY.push(dy);
    RIMD.push(d);
    for (let s = 0; s < 4; s++) {
      const sx = dx + ((s & 1) * 128 - 64);
      const sy = dy + ((s >> 1) * 128 - 64);
      const q = sx * sx + sy * sy;
      const r2 = RL * RL * 65536;
      RIMZ.push(q >= r2 ? -1 : Math.floor((isqrt(r2 - q) * 16384) / (RL * 256)));
    }
  }
}
const NRIM = RIMI.length;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
// the moon's own stream for the vents, the tides, the bursts and the drift of the view, so a knob does not reshuffle them
function nextE(st) {
  let s = st.es;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.es = s;
  return s;
}
const rndInt = (st, n) => ((nextE(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    es: 1,
    pt: new Uint8Array(N),
    ps: new Uint8Array(N), // size, 0..255
    px: new Int32Array(N),
    py: new Int32Array(N),
    pz: new Int32Array(N),
    vx: new Int32Array(N),
    vy: new Int32Array(N),
    vz: new Int32Array(N),
    // the light the grains leave, a long exposure that fades by a sixth a step: full size for the big grains and
    // a half-size grid of 2 by 2 LEDs for the fine ones
    tr: new Uint16Array(NPIX),
    tg: new Uint16Array(NPIX),
    tb: new Uint16Array(NPIX),
    hr: new Uint16Array(HW * HH),
    hg: new Uint16Array(HW * HH),
    hb: new Uint16Array(HW * HH),
    // vents: fissure, place along it and its lean, in 4096ths of the radius; how strong; steps left
    js: new Int32Array(JN),
    ju: new Int32Array(JN),
    ja: new Int32Array(JN),
    jb: new Int32Array(JN),
    jw: new Int32Array(JN),
    jl: new Int32Array(JN),
    act: [256, 256, 256, 256], // how open each fissure is, in 256ths
    tp: 0, // the orbit
    vph: 0, // the view's turn about the pole
    vsp: 190, // and how fast it turns
    psi: 0, // where the Sun stands round the moon on the sky
    pw: 0,
    wob: 0, // a small nod of the view
    acc: 0,
    bt: 0, // a burst: steps left, fissure, place
    bs: 0,
    bu: 0,
    bw: 0, // steps until the next one
    cursor: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the four fissures run along x, 0.14 of the radius apart, bowed a little toward the pole's far side
const fissW = (s, u) => (s - 2) * 573 + 287 + ((((u * u) >> 12) * 1229) >> 12);

function newVent(st, j) {
  st.js[j] = rndInt(st, 4);
  st.ju[j] = rndInt(st, 2253) - 1126;
  st.ja[j] = rndInt(st, 4915) - 2457;
  st.jb[j] = rndInt(st, 3277) - 1638;
  st.jw[j] = 64 + rndInt(st, 192);
  st.jl[j] = 300 + rndInt(st, 1500);
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.es = (rnd32() | 1) >>> 0;
  st.pt.fill(FREE);
  for (let j = 0; j < JN; j++) newVent(st, j);
  st.tp = rndInt(st, 1024) << 10;
  st.vph = rndInt(st, 1024) << 10;
  st.pw = rndInt(st, 1024) << 10;
  st.bw = 300 + rndInt(st, 900);
}

// a free slot near the cursor, or the one at the cursor
function alloc(st) {
  let i = st.cursor;
  for (let k = 0; k < 48; k++) {
    if (st.pt[i] === FREE) break;
    i++;
    if (i >= N) i = 0;
  }
  st.cursor = i + 1 >= N ? 0 : i + 1;
  return i;
}

// one grain from fissure s at u (4096ths of the radius along it), leaning a along the fissure and b across,
// at speed f (4096ths of the escape speed)
function launch(st, s, u, a, b, f, size) {
  const w = fissW(s, u);
  const q = (u * u + w * w) >> 12;
  const y = YT[Math.min(1024, q)];
  const dx = u + a;
  const dz = w + b;
  const m2 = (dx * dx + y * y + dz * dz) >> 12;
  const inv = ISQ[Math.max(0, Math.min(768, (m2 - 2048) >> 3))];
  const sp = (VESC * f) >> 12;
  const i = alloc(st);
  st.pt[i] = LIVE;
  st.ps[i] = size;
  // a sixteenth of an LED above the ice
  st.px[i] = u * 289;
  st.py[i] = y * 289;
  st.pz[i] = w * 289;
  st.vx[i] = (((dx * inv) >> 12) * sp) >> 12;
  st.vy[i] = (((y * inv) >> 12) * sp) >> 12;
  st.vz[i] = (((dz * inv) >> 12) * sp) >> 12;
}

function step(st) {
  // the orbit: the fissures open toward the far point, each fissure a quarter turn after the last
  st.tp = (st.tp + 852) & (PH - 1);
  for (let s = 0; s < 4; s++) {
    const tgt = 256 + ((sinP(st.tp + s * 262144) * 150) >> 14);
    st.act[s] += rndInt(st, 41) - 20 + ((tgt - st.act[s]) >> 6);
    st.act[s] = Math.max(40, Math.min(480, st.act[s]));
  }
  // the view turns round the pole, sometimes faster and sometimes slower, and nods; the Sun wanders on the sky
  st.vsp += rndInt(st, 9) - 4 - ((st.vsp - 190) >> 7);
  st.vsp = Math.max(40, Math.min(420, st.vsp));
  st.vph = (st.vph + st.vsp) & (PH - 1);
  st.pw = (st.pw + 157) & (PH - 1);
  st.wob += rndInt(st, 61) - 30 - (st.wob >> 6);
  st.wob = Math.max(-3000, Math.min(3000, st.wob));
  // vents die and others open
  for (let j = 0; j < JN; j++) {
    st.jl[j]--;
    if (st.jl[j] <= 0) newVent(st, j);
  }
  // now and then a stretch of one fissure bursts
  if (st.bt > 0) st.bt--;
  else {
    st.bw--;
    if (st.bw <= 0) {
      st.bt = 90 + rndInt(st, 150);
      st.bs = rndInt(st, 4);
      st.bu = rndInt(st, 1639) - 819;
      st.bw = 600 + rndInt(st, 1500);
    }
  }
  const tide = 256 + ((sinP(st.tp) * 100) >> 14);
  const pc = (st.k1 + 4096) >> 1; // the share of grains from curtains, in 4096ths
  const b0 = 2050 + ((st.k2 * 400) >> 12);
  st.acc += (5600 * tide) >> 8;
  while (st.acc >= 256) {
    st.acc -= 256;
    const r = next(st);
    const size = r & 255;
    // small grains leave faster
    const spread = 200 + (((255 - size) * 900) >> 8);
    const f = b0 + ((((r >>> 8) & 4095) * spread) >> 12);
    const r2 = next(st);
    if (((r2 >>> 20) & 4095) < pc) {
      const s = r2 & 3;
      if (((r2 >>> 2) & 511) >= st.act[s]) continue;
      const u = ((((r2 >>> 11) & 2047) * 9) >> 3) - 1152;
      const r3 = next(st);
      const a = (((r3 & 4095) - 2048) * (800 + ((size * 800) >> 8))) >> 11;
      const b = (((r3 >>> 12) & 255) - 128);
      launch(st, s, u, a, b, f, size);
    } else {
      const j = (r2 >>> 8) % JN;
      if (((r2 >>> 2) & 511) >= ((st.jw[j] * st.act[st.js[j]]) >> 8)) continue;
      const r3 = next(st);
      const a = st.ja[j] + (((r3 & 1023) - 512) >> 3);
      const b = st.jb[j] + ((((r3 >>> 10) & 1023) - 512) >> 3);
      launch(st, st.js[j], st.ju[j], a, b, f, size);
    }
  }
  if (st.bt > 0) {
    for (let k = 0; k < 9; k++) {
      const r = next(st);
      const size = r & 255;
      const f = b0 + 1000 + ((((r >>> 8) & 4095) * 900) >> 12);
      const u = st.bu + ((((r >>> 20) & 1023) - 512) >> 1);
      launch(st, st.bs, u, (((r >>> 12) & 255) - 128) * 4, 0, f, size);
    }
  }
  // gravity, then the step
  for (let i = 0; i < N; i++) {
    if (st.pt[i] === FREE) continue;
    const x6 = st.px[i] >> 10;
    const y6 = st.py[i] >> 10;
    const z6 = st.pz[i] >> 10;
    const r2 = x6 * x6 + y6 * y6 + z6 * z6;
    if (r2 < R2Q12) {
      st.pt[i] = FREE;
      continue;
    }
    const bin = Math.min(4096, r2 >> 14);
    const k = KT[bin] + (((KT[bin + 1] - KT[bin]) * ((r2 >> 6) & 255)) >> 8);
    st.vx[i] -= (k * (st.px[i] >> 8)) >> 16;
    st.vy[i] -= (k * (st.py[i] >> 8)) >> 16;
    st.vz[i] -= (k * (st.pz[i] >> 8)) >> 16;
    st.px[i] += st.vx[i];
    st.py[i] += st.vy[i];
    st.pz[i] += st.vz[i];
    const ax = st.px[i] >> 16;
    const az = st.pz[i] >> 16;
    const ay = st.py[i] >> 16;
    // gone out of the sides, or so high and still climbing that it will not be back in view for a long while
    if (ax > 50 || ax < -50 || az > 50 || az < -50 || ay < -50 || (ay > 112 && st.vy[i] > 0)) st.pt[i] = FREE;
  }
  light(st);
}

// the view and the Sun this step: V holds the turn about the pole (cos, sin), the pole's tip toward you (cos, sin),
// the Sun's direction (x, y, z, Q14), its bearing on the sky (cos, sin) and alpha in quarter degrees
const V = new Int32Array(11);
// each size's light this step
const cr = new Int32Array(8);
const cg = new Int32Array(8);
const cbl = new Int32Array(8);
function view(st) {
  const u3 = (st.k3 + 4096) >> 1;
  const al = 2913 + ((((u3 * u3) >> 12) * 128166) >> 12);
  const psi = 340000 + ((sinP(st.pw) * 40000) >> 14);
  const sa = sinP(al);
  const scx = cosP(psi);
  const scy = sinP(psi);
  const tau = ((st.k4 * 116508) >> 12) + st.wob;
  V[0] = cosP(st.vph);
  V[1] = sinP(st.vph);
  V[2] = cosP(tau);
  V[3] = sinP(tau);
  V[4] = (sa * scx) >> 14;
  V[5] = (sa * scy) >> 14;
  V[6] = -cosP(al);
  V[7] = scx;
  V[8] = scy;
  V[9] = Math.floor(al / 728);
}

// add light at (x, y) in 256ths of an LED to the four places round it on a grid w by h
function splat(R, G, B, w, h, x, y, cr, cg, cb) {
  const u = x - 128;
  const v = y - 128;
  const ix = u >> 8;
  const iy = v >> 8;
  if (ix < -1 || ix >= w || iy < -1 || iy >= h) return;
  const fx = u & 255;
  const fy = v & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const o = iy * w + ix;
    if (ix >= 0) {
      R[o] = Math.min(65535, R[o] + ((cr * w00) >> 8));
      G[o] = Math.min(65535, G[o] + ((cg * w00) >> 8));
      B[o] = Math.min(65535, B[o] + ((cb * w00) >> 8));
    }
    if (ix + 1 < w) {
      R[o + 1] = Math.min(65535, R[o + 1] + ((cr * w10) >> 8));
      G[o + 1] = Math.min(65535, G[o + 1] + ((cg * w10) >> 8));
      B[o + 1] = Math.min(65535, B[o + 1] + ((cb * w10) >> 8));
    }
  }
  if (iy + 1 < h) {
    const o = (iy + 1) * w + ix;
    if (ix >= 0) {
      R[o] = Math.min(65535, R[o] + ((cr * w01) >> 8));
      G[o] = Math.min(65535, G[o] + ((cg * w01) >> 8));
      B[o] = Math.min(65535, B[o] + ((cb * w01) >> 8));
    }
    if (ix + 1 < w) {
      R[o + 1] = Math.min(65535, R[o + 1] + ((cr * w11) >> 8));
      G[o + 1] = Math.min(65535, G[o + 1] + ((cg * w11) >> 8));
      B[o + 1] = Math.min(65535, B[o + 1] + ((cb * w11) >> 8));
    }
  }
}

// the step's light: the exposure fades, and each grain the Sun reaches and the moon does not hide adds its light
function light(st) {
  view(st);
  const cf = V[0];
  const sf = V[1];
  const ct = V[2];
  const stt = V[3];
  const sx = V[4];
  const sy = V[5];
  const sz = V[6];
  const aq = V[9];
  // each size's light, its forward lobe read at alpha; the exposure opens as the Sun moves off the line
  const gain = 256 + Math.max(0, aq - 48) * 2;
  for (let b = 0; b < 8; b++) {
    const e = EXPT[Math.min(255, (aq * GD[b]) >> 8)];
    const w = (((GW[b] * e) >> 12) * gain) >> 8;
    cr[b] = (GR[b] * w) >> 8;
    cg[b] = (GG[b] * w) >> 8;
    cbl[b] = (GB[b] * w) >> 8;
  }
  const tr = st.tr;
  const tg = st.tg;
  const tb = st.tb;
  for (let o = 0; o < NPIX; o++) {
    if ((tr[o] | tg[o] | tb[o]) === 0) continue;
    tr[o] = (tr[o] * FADE) >> 8;
    tg[o] = (tg[o] * FADE) >> 8;
    tb[o] = (tb[o] * FADE) >> 8;
  }
  const hr = st.hr;
  const hg = st.hg;
  const hb = st.hb;
  for (let o = 0; o < HW * HH; o++) {
    if ((hr[o] | hg[o] | hb[o]) === 0) continue;
    hr[o] = (hr[o] * FADE) >> 8;
    hg[o] = (hg[o] * FADE) >> 8;
    hb[o] = (hb[o] * FADE) >> 8;
  }
  for (let i = 0; i < N; i++) {
    if (st.pt[i] === FREE) continue;
    const x8 = st.px[i] >> 8;
    const y8 = st.py[i] >> 8;
    const z8 = st.pz[i] >> 8;
    const X = (x8 * cf + z8 * sf) >> 14;
    const Z1 = (z8 * cf - x8 * sf) >> 14;
    const Y = (y8 * ct - Z1 * stt) >> 14;
    const Z = (y8 * stt + Z1 * ct) >> 14;
    const X6 = X >> 2;
    const Y6 = Y >> 2;
    const Z6 = Z >> 2;
    const q2 = X6 * X6 + Y6 * Y6;
    // behind the moon
    if (Z < 0 && q2 < R6SQ) continue;
    // in its shadow
    const p = (X6 * sx + Y6 * sy + Z6 * sz) >> 14;
    if (p < 0 && q2 + Z6 * Z6 - p * p < R6SQ) continue;
    const b = st.ps[i] >> 5;
    if (b < 3) splat(hr, hg, hb, HW, HH, (CX + X) >> 1, (CY - Y) >> 1, cr[b], cg[b], cbl[b]);
    else splat(tr, tg, tb, W, H, CX + X, CY - Y, cr[b], cg[b], cbl[b]);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LR = new Uint16Array(NPIX);
const LG = new Uint16Array(NPIX);
const LB = new Uint16Array(NPIX);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  view(st);
  const sx = V[4];
  const sy = V[5];
  const sz = V[6];
  const scx = V[7];
  const scy = V[8];
  const aq = V[9];
  // the big grains' exposure, and the fine grains' grid spread over the LEDs: each LED takes 9/16 of its own cell
  // and the rest from the next ones over
  const hr = st.hr;
  const hg = st.hg;
  const hb = st.hb;
  for (let y = 0; y < H; y++) {
    const cy = y >> 1;
    const ny = y & 1 ? Math.min(HH - 1, cy + 1) : Math.max(0, cy - 1);
    const ra = cy * HW;
    const rb = ny * HW;
    const o = y * W;
    for (let x = 0; x < W; x++) {
      const cx = x >> 1;
      const nx = x & 1 ? Math.min(HW - 1, cx + 1) : Math.max(0, cx - 1);
      const a = ra + cx;
      const b = ra + nx;
      const d = rb + cx;
      const e = rb + nx;
      LR[o + x] = Math.min(65535, st.tr[o + x] + ((hr[a] * 9 + (hr[b] + hr[d]) * 3 + hr[e]) >> 4));
      LG[o + x] = Math.min(65535, st.tg[o + x] + ((hg[a] * 9 + (hg[b] + hg[d]) * 3 + hg[e]) >> 4));
      LB[o + x] = Math.min(65535, st.tb[o + x] + ((hb[a] * 9 + (hb[b] + hb[d]) * 3 + hb[e]) >> 4));
    }
  }
  // the rim: the ice the Sun reaches over the limb, and a hair of light from the haze just outside it
  const hz = 60 + ((EXPT[Math.min(255, (aq * 80) >> 8)] * 260) >> 12);
  for (let k = 0; k < NRIM; k++) {
    const o = RIMI[k];
    const dx = RIMX[k];
    const dy = RIMY[k];
    const d = RIMD[k];
    const c = Math.trunc((dx * scx + dy * scy) / d) >> 6; // toward the Sun, the cosine in 256ths
    let lit = 0;
    for (let s = 0; s < 4; s++) {
      const nz = RIMZ[k * 4 + s];
      if (nz < 0) continue;
      const sxx = dx + ((s & 1) * 128 - 64);
      const syy = dy + ((s >> 1) * 128 - 64);
      // n . S in Q14, with n = (x / R, y / R, nz)
      const ns = Math.trunc((sxx * sx + syy * sy) / (RL * 256)) + ((nz * sz) >> 14);
      if (ns > 0) lit += ns;
    }
    let v = (lit * 3) >> 6;
    // the haze: a thin ring just past the limb, brightest toward the Sun and toward the pole
    const e = d - RL * 256;
    if (e > -128 && e < 512) {
      const fall = e < 0 ? 256 + (e << 1) : Math.max(0, 256 - (e >> 1));
      const up = Math.max(0, c) + Math.max(0, Math.trunc((dy << 8) / d)) + 40;
      v += (((fall * up) >> 8) * hz) >> 8;
    }
    if (v <= 0) continue;
    LR[o] = Math.min(65535, LR[o] + ((v * 255) >> 8));
    LG[o] = Math.min(65535, LG[o] + ((v * 236) >> 8));
    LB[o] = Math.min(65535, LB[o] + ((v * 210) >> 8));
  }
  // most of the panel is black sky, already clear, so only lit LEDs are written
  for (let o = 0; o < NPIX; o++) {
    if ((LR[o] | LG[o] | LB[o]) === 0) continue;
    const r = Math.min(4095, LR[o]);
    const g = Math.min(4095, LG[o]);
    const b = Math.min(4095, LB[o]);
    display.setPixel(o & 63, o >> 6, TONE[r], TONE[g], TONE[b]);
  }
}
