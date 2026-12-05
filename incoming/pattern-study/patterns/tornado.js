// ===== Patternflow pattern =====
// Title:   Tornado
// Family:  tornado
// Idea:    A tornado stands on a flat dark plain under a green-grey wall cloud, its pale condensation funnel narrowing from the cloud base to a rope that wanders and leans and rotates as a striped cylinder, a rust-brown dust skirt boiling where it meets the ground and dark debris orbiting it in front and behind, while lightning flickers inside the cloud base and floods the funnel blue-white, and suction vortices circle inside the parent funnel and make it wide and ragged.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the supercell tornado and the swirl ratio of vortex chamber experiments (Ward 1972, Church et al. 1979, years from memory); the funnel as a rotating striped cylinder and the drawing original, pattern round 349
// Round:   349
// ===============================
// @matrix 64x128
// @knobs Vortices=1..5, Funnel=0..4, Debris=0..1, Lean=-1..1
//
// Knob 1: Vortices. How many vortices share the funnel, 1 to 5, opening at 1. One is a single clean funnel. Each one more sends a dark suction vortex circling inside it (four at most), each at a rate and a height twist of its own, and adds a quarter of the radius to the parent funnel, so five vortices make it twice as wide, and its edge wobbles from a quarter of an LED to a few, the way a high swirl ratio breaks one vortex into several.
// Knob 2: Funnel. How wide the funnel and its skirt are, 0 to 4, opening at 2. With one vortex, at 0 it is a rope: 20 LED across under the cloud, 3 at the ground, the skirt 18 wide. At 2 it is a classic cone, 42 across at the top and 7 at the foot, the skirt 38. At 4 it is a wedge, 64 across at the top and still 20 at the foot, the skirt 58. The funnel wiggles less as it gets fatter.
// Knob 3: Debris. How much the vortex has picked up, 0 to 1, opening at 0. The orbiting pieces go from 14 small ones, 2 to 3 LED tall, to 32 large ones, 4 to 6 tall. The funnel darkens from pale to rust-brown, a sixth of the way at the cloud end and all the way by two thirds down. The dust skirt grows up to 12 LED wider each side and 12 rows taller, and a brown haze comes up over the low sky and the plain.
// Knob 4: Lean. The funnel's shear, -1 to 1, opening at 0.06. Turned right it moves the ground end up to 24 LED right and the cloud end up to 12 LED left, and bows the funnel an extra 6 LED the same way as the ground end. At either end the foot reaches the edge of the panel, and now and then a little past it.
//
// The picture. A cloud deck of two moving layers of noise, bruised slate at the top and sick green-grey lower down, its lower edge pulled down into a wall cloud over the funnel and darker underneath. Under it a lighter green-grey sky that brightens to a haze at the horizon, a pale shaft of light coming down at the right, a dark tree line at row 98 and the plain below it, dark olive with broad furrows and a lit patch under the shaft. The funnel runs from row 34, inside the cloud, to the ground at row 112.
//
// The funnel. A radius for each row from a mix of four profiles (a square root, a line, a square, a cube) weighted by the Funnel knob, plus two travelling wobbles on a clock of 5.3 s. The centre line bows toward the ground end and wiggles on two clocks of 7.3 and 4.1 s, the ground end wanders on two more of 37 and 91 s, and the cloud end drifts on one of 53 s. Across a row the funnel is a cylinder seen from the front: an arcsine table turns the place across it into the angle round the axis, and seven dark bands round the turn, each with a narrower one between, and a noise texture that turns at its own rate are read at that angle plus a phase that rotates and swings with height, so the stripes bunch up at the edges the way a real cylinder's do. Light comes from the right. The cylinder is thick in the middle and thin at the limb, which gives the soft edge.
//
// Suction vortices. Each is a dark core with a pale rim, laid on the funnel at a place that circles the axis at 0.23 to 0.55 turns a second and twists with height. A vortex fades in or out over half a second when the knob moves.
//
// Flashes. A flash picks a place in the cloud, strikes one to three times 0.07 to 0.12 s apart, and each stroke lights the cloud around that place, the funnel and a little of everything else toward blue-white, then fades with a time constant of 0.09 s. Flashes come 2.5 to 14 s apart.
//
// Debris. Thirty-two pieces, each with its own rate round the funnel (0.18 to 0.5 turns a second), orbit radius and climb. A piece rises slowly near the ground and faster higher, so they gather low, and takes 25 to 100 s to reach the cloud, where it starts again at the ground. A piece in the back half of its orbit is drawn behind the funnel, dimmer, and one in the front half in front of it, and the orbit is tipped so the front pieces ride lower.
//
// The device twin, tornado.h, draws the same frames: every table is built with integer arithmetic (a sine from Bhaskara's rational formula, the arcsine searched in it, a hashed value noise), every clock is a 32-bit count of microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const YTOP = 34;
const YG = 112;
const HZ = 98;
const NR = YG - YTOP + 1;
const NP = 32;
const N1 = 7;
const BASE0 = 44;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(1024); // Q14, 1024 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
const isqrt = (n) => {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // t 0..256 to 0..256

// across the cylinder: angle round the axis, thickness (alpha) and light, by place -1..1 in 256 steps
const AS = new Int16Array(256);
const ALPHA = new Uint8Array(256);
const LIGHT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = 2 * i - 255;
  const target = ((t * 16384) / 255) | 0;
  let lo = -256, hi = 256;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (SIN[m & 1023] >= target) hi = m;
    else lo = m + 1;
  }
  AS[i] = lo;
  const isq = isqrt(65025 - t * t);
  ALPHA[i] = Math.min(255, (isq * 7) >> 2);
  const dot = (t * 154 + isq * 205) >> 8;
  LIGHT[i] = clampi(96 + ((dot * 160) >> 8), 64, 255);
}
// stripes round the funnel: soft dark bands, a narrower one between each pair
const STR1 = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const d1 = Math.min(i, 256 - i);
  const d2 = Math.abs(i - 128);
  const b1 = d1 < 44 ? smooth(((44 - d1) * 256) / 44 | 0) : 0;
  const b2 = d2 < 20 ? smooth(((20 - d2) * 256) / 20 | 0) : 0;
  STR1[i] = 255 - ((b1 * 150) >> 8) - ((b2 * 60) >> 8);
}
// a vortex's cross-section: dark core, bright rim, over two radii in 128 steps
const KERN = new Int16Array(128);
for (let i = 0; i < 128; i++) {
  let v = 0;
  if (i < 52) v -= (190 * smooth(((52 - i) * 256) / 52 | 0)) >> 8;
  const dr = Math.abs(i - 64);
  if (dr < 16) v += (70 * smooth(((16 - dr) * 256) / 16 | 0)) >> 8;
  KERN[i] = v;
}
const SOFT = new Uint8Array(256); // a soft ellipse: 1 - d^2, squared
const SK = new Uint8Array(256); // the dust skirt's cross-section
const SHP = new Uint8Array(32); // the shaft of light's cross-section
const FLG = new Uint8Array(256); // a flash's glow with distance
for (let i = 0; i < 256; i++) {
  const o = 256 - i;
  SOFT[i] = (o * o * 255) >> 16;
  SK[i] = (smooth(Math.min(256, (o * 358) >> 8)) * 255) >> 8;
  FLG[i] = (o * o * 255) >> 16;
}
for (let i = 0; i < 32; i++) {
  const o = 32 - i;
  SHP[i] = (o * o * 255) >> 10;
}

// per row of the funnel
const PW0 = new Int32Array(NR), PW1 = new Int32Array(NR), PW2 = new Int32Array(NR), PW3 = new Int32Array(NR);
const EB = new Int32Array(NR), RR = new Int32Array(NR), SINPI = new Int32Array(NR);
const TOPA = new Int32Array(NR), DW = new Int32Array(NR), VF = new Int32Array(NR);
for (let r = 0; r < NR; r++) {
  const om = 65536 - ((r * 65536 / (NR - 1)) | 0);
  const s = 65536 - om;
  PW1[r] = om;
  PW2[r] = ((om >> 1) * (om >> 1)) >> 14;
  PW3[r] = ((PW2[r] >> 1) * (om >> 1)) >> 14;
  PW0[r] = isqrt(om * 65536);
  const s2 = ((s >> 1) * (s >> 1)) >> 14;
  EB[r] = ((2 * s2 + (((s2 >> 1) * (s >> 1)) >> 14)) / 3) | 0;
  RR[r] = ((r * 256) / (NR - 1)) | 0;
  const q = r * (NR - 1 - r);
  SINPI[r] = Math.floor((262144 * q) / (5 * (NR - 1) * (NR - 1) - 4 * q));
  TOPA[r] = r < 16 ? smooth(((r * 256) / 16) | 0) : 256;
  DW[r] = (smooth(clampi((((RR[r] + 60) * 256) / 230) | 0, 0, 256)) * 256) >> 8;
  VF[r] = smooth(clampi((((RR[r] - 26) * 256) / 84) | 0, 0, 256));
}
const LOWER = new Uint8Array(64);
for (let k = 0; k < 64; k++) LOWER[k] = k < 24 ? (((24 - k) * (24 - k) * 10) / 576) | 0 : 0;
const CB = new Uint8Array(H);
for (let y = 0; y < H; y++) CB[y] = 6 + Math.min(y, 14) + (y > 14 ? Math.min(y - 14, 10) >> 1 : 0);
const TREEH = new Uint8Array(W);

// colour ramps from keyframes [index, r, g, b]
function ramp(out, n, keys) {
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < keys.length - 2 && i >= keys[k + 1][0]) k++;
    const a = keys[k], b = keys[k + 1];
    const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
  }
}
const PALA = new Uint8Array(128 * 3); // the clean funnel, dark side to lit side
const PALB = new Uint8Array(128 * 3); // the same loaded with dust
const CR = new Uint8Array(64 * 3); // cloud, dark to bright
const ROWC = new Uint8Array(H * 3); // sky and plain by row
const DUSTR = new Uint8Array(64 * 3); // dust by density
ramp(PALA, 128, [[0, 92, 102, 116], [56, 160, 174, 180], [127, 246, 249, 240]]);
ramp(PALB, 128, [[0, 30, 22, 20], [56, 84, 60, 44], [127, 150, 112, 82]]);
ramp(CR, 64, [[0, 30, 32, 52], [16, 54, 58, 74], [30, 74, 88, 84], [46, 104, 124, 102], [63, 158, 176, 142]]);
ramp(ROWC, H, [[0, 48, 56, 70], [26, 52, 62, 62], [48, 60, 76, 68], [70, 76, 92, 76], [97, 128, 140, 104], [98, 66, 66, 46], [127, 34, 32, 26]]);
ramp(DUSTR, 64, [[0, 66, 50, 40], [30, 112, 84, 62], [63, 168, 136, 104]]);
for (let y = HZ; y < H; y++) {
  const m = 256 + ((SIN[(9000 / (y - HZ + 8)) & 1023] * 22) >> 14);
  for (let c = 0; c < 3; c++) ROWC[y * 3 + c] = (ROWC[y * 3 + c] * m) >> 8;
}

// tileable value noise, 64 by 64: three octaves, cells 16x8, 8x4 and 4x2
function hsh(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}
const TEX = new Uint8Array(64 * 64);
function octave(x, y, cw, ch, o) {
  const nx = 64 / cw, ny = 64 / ch;
  const ix = (x / cw) | 0, iy = (y / ch) | 0;
  const fx = (((x % cw) * 256) / cw) | 0, fy = (((y % ch) * 256) / ch) | 0;
  const sx = smooth(fx), sy = smooth(fy);
  const v00 = hsh(ix, iy, o), v10 = hsh((ix + 1) % nx, iy, o), v01 = hsh(ix, (iy + 1) % ny, o), v11 = hsh((ix + 1) % nx, (iy + 1) % ny, o);
  const top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    const t = (octave(x, y, 16, 8, 1) * 128 + octave(x, y, 8, 4, 2) * 80 + octave(x, y, 4, 2, 3) * 48) >> 8;
    TEX[y * 64 + x] = clampi(128 + (((t - 128) * 3) >> 1), 0, 255);
  }
for (let x = 0; x < W; x++) TREEH[x] = 2 + (hsh(x >> 1, 7, 9) % 3);

// ---------------------------------------------------------------- state
const VRATE = [1330, 1850, 990, 2360]; // suction vortices, turns a second times 4295
const VTWK = [5, -3, 8, -6]; // their twist with height, in 1/1024 turns a row
const VRHO = [133, 102, 158, 118]; // their orbit radius over the funnel's, Q8
const KIND = [[34, 28, 30], [76, 50, 36], [144, 88, 50], [28, 28, 38]];

function newState() {
  const st = {
    init: false, nv: 1, fq: 128, dq: 0, lq: 15,
    vs: new Int32Array(4),
    vph: new Uint32Array([0x00000000, 0x55555555, 0xaaaaaaaa, 0x3c3c3c3c]),
    cTop: 0x2a000000, cG1: 0x71c00000, cG2: 0x13000000, cW1: 0x5d000000, cW2: 0x0e000000,
    cR1: 0x39000000, cSw: 0x48000000, cPt: 0x21000000, cSh: 0x66000000, cRm: 0x7a000000,
    rot1: 0x30000000, rot2: 0x9c000000, scA: 0x0d000000, scB: 0xa0000000, scD: 0x50000000, scE: 0x31000000,
    fwait: 2800000, fleft: 0, flash: 0, fx: 32, fy: 24,
    ds: new Int32Array(NP), dth: new Uint32Array(NP), drho: new Int32Array(NP), dom: new Int32Array(NP), dvy: new Int32Array(NP), dkind: new Int32Array(NP),
    fb: new Uint8Array(W * H * 3),
  };
  return st;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.init) {
    // the debris, scattered once: four draws a piece
    for (let k = 0; k < NP; k++) {
      const a = rnd32(), b = rnd32(), c = rnd32(), d = rnd32();
      const u = a >>> 16;
      st.ds[k] = (u * u) >>> 16;
      st.dth[k] = b;
      st.drho[k] = 270 + (((c >>> 16) * 180) >>> 16);
      st.dom[k] = 773 + (((c & 0xffff) * 1375) >>> 16);
      st.dvy[k] = 600 + (((d >>> 16) * 1800) >>> 16);
      st.dkind[k] = d & 3;
    }
  }
  const kv = (input && input.knobValues) || [1, 2, 0, 0.06];
  const v0 = kv[0] < 1 ? 1 : kv[0] > 5 ? 5 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const nv = Math.floor(v0 + 0.5);
  st.nv = nv;
  st.fq = Math.floor(v1 * 64 + 0.5);
  st.dq = Math.floor(v2 * 256 + 0.5);
  st.lq = Math.floor(v3 * 256 + 0.5);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.cTop = add(st.cTop, 81);
  st.cG1 = add(st.cG1, 116);
  st.cG2 = add(st.cG2, 47);
  st.cW1 = add(st.cW1, 588);
  st.cW2 = add(st.cW2, 1048);
  st.cR1 = add(st.cR1, 810);
  st.cSw = add(st.cSw, 148);
  st.cPt = add(st.cPt, 70);
  st.cSh = add(st.cSh, 100);
  st.cRm = add(st.cRm, 187);
  st.rot1 = (st.rot1 + Math.imul(us, 1100 + ((SIN[st.cRm >>> 22] * 420) >> 14))) >>> 0;
  st.rot2 = (st.rot2 + Math.imul(us, 470 + ((SIN[(st.cRm >>> 22) + 300 & 1023] * 180) >> 14))) >>> 0;
  st.scA = add(st.scA, 40);
  st.scB = (st.scB - Math.imul(us, 74)) >>> 0;
  st.scD = add(st.scD, 160);
  st.scE = (st.scE - Math.imul(us, 55)) >>> 0;
  for (let k = 0; k < 4; k++) st.vph[k] = add(st.vph[k], VRATE[k]);

  // suction vortices fade in and out over half a second
  const step = Math.floor(us / 1953);
  for (let k = 0; k < 4; k++) {
    const target = k < nv - 1 ? 256 : 0;
    let v = st.vs[k];
    if (!st.init) v = target;
    else if (v < target) v = Math.min(target, v + step);
    else if (v > target) v = Math.max(target, v - step);
    st.vs[k] = v;
  }
  st.init = true;

  // lightning
  st.fwait -= us;
  if (st.fwait <= 0) {
    if (st.fleft === 0) {
      const a = rnd32(), b = rnd32();
      st.fx = 6 + (((a >>> 16) * 52) >>> 16);
      st.fy = 12 + (((a & 0xffff) * 22) >>> 16);
      st.fleft = 1 + ((b >>> 20) % 3);
      st.flash = 65535;
    } else st.flash = 45000;
    st.fleft--;
    st.fwait = st.fleft > 0 ? 70000 + (rnd32() >>> 26) * 800 : 2500000 + (rnd32() >>> 12) * 11;
  }
  st.flash -= Math.floor((st.flash * Math.min(us, 90000)) / 90000);

  // debris
  for (let k = 0; k < NP; k++) {
    st.dth[k] = (st.dth[k] + Math.imul(us, st.dom[k])) >>> 0;
    const s = st.ds[k];
    const ds = (((((st.dvy[k] * us) / 1000000) | 0) * (26214 + s)) >> 16);
    if (s + ds >= 65536) {
      const a = rnd32(), b = rnd32();
      st.ds[k] = a >>> 22;
      st.dth[k] = b;
      st.drho[k] = 270 + (((a >>> 10) & 255) * 180 >> 8);
    } else st.ds[k] = s + ds;
  }
}

// ---------------------------------------------------------------- draw
const xcQ = new Int32Array(NR), rq = new Int32Array(NR), ivR = new Int32Array(NR);
const ph1 = new Int32Array(NR), pu = new Int32Array(NR), dmx = new Int32Array(NR);
const vmod = new Int32Array(W + 2);
const base = new Int32Array(W + 1);
const cwk = new Int32Array(33 * 3);
const ROWH = new Int32Array(H * 3);
const sxQ = new Int32Array(H), swQ = new Int32Array(H), swI = new Int32Array(H);

function mix(fb, p, r, g, b, a) {
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
}

function blob(fb, cx, cy, hl, hh, alpha, r, g, b) {
  const ihl = (65536 / hl) | 0, ihh = (65536 / hh) | 0;
  const x0 = Math.max(0, (cx - hl) >> 8), x1 = Math.min(W - 1, (cx + hl) >> 8);
  const y0 = Math.max(0, (cy - hh) >> 8), y1 = Math.min(H - 1, (cy + hh) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = Math.abs(((y << 8) + 128 - cy) * ihh) >> 8;
    const dy2 = (dy * dy) >> 8;
    if (dy2 >= 256) continue;
    for (let x = x0; x <= x1; x++) {
      const dx = Math.abs(((x << 8) + 128 - cx) * ihl) >> 8;
      const d2 = ((dx * dx) >> 8) + dy2;
      if (d2 >= 256) continue;
      mix(fb, (y * W + x) * 3, r, g, b, (SOFT[d2] * alpha) >> 8);
    }
  }
}

function pieces(st, front, np) {
  const fb = st.fb;
  const ss = 200 + ((st.dq * 150) >> 8);
  const skx = 1536 + st.dq * 8;
  const fl = st.flash >> 8;
  for (let k = 0; k < np; k++) {
    const s = st.ds[k];
    const th = st.dth[k] >>> 22;
    const sn = SIN[th], c = SIN[(th + 256) & 1023];
    if ((c > 0) !== front) continue;
    const yb = YG - 4 - ((s * 68) >> 16);
    const r = clampi(yb - YTOP, 0, NR - 1);
    const rad = ((rq[r] * st.drho[k]) >> 8) + ((((65536 - s) >> 4) * skx) >> 12);
    const px = xcQ[r] + ((rad * sn) >> 14);
    const py = (yb << 8) + 128 + ((((rad * c) >> 14) * 46) >> 8);
    const hf = 256 - (((s >> 8) * (s >> 8)) >> 8);
    const kind = st.dkind[k];
    let hh = (((360 + 70 * kind) * ss) >> 8);
    let al = front ? 250 : 120;
    if (!front) hh = (hh * 218) >> 8;
    al = (al * hf) >> 8;
    const col = KIND[kind];
    let cr = col[0], cg = col[1], cb = col[2];
    if (fl) {
      const f = (fl * 150) >> 8;
      cr += ((226 - cr) * f) >> 8;
      cg += ((238 - cg) * f) >> 8;
      cb += ((255 - cb) * f) >> 8;
    }
    blob(fb, px, py, (hh * 300) >> 8, hh, al, cr, cg, cb);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const fq = st.fq, dq = st.dq, lq = st.lq, nv = st.nv;
  const fl8 = st.flash >> 8;
  const flF = (fl8 * 190) >> 8;

  // ---- the funnel, row by row: centre, radius, phases
  let vsum = 0;
  for (let k = 0; k < 4; k++) vsum += st.vs[k];
  const xTop = 8192 + ((768 * SIN[st.cTop >>> 22]) >> 14) - lq * 12;
  const xG = 8192 + lq * 24 + ((1792 * SIN[st.cG1 >>> 22]) >> 14) + ((1024 * SIN[st.cG2 >>> 22]) >> 14);
  let w0, w1, w2, w3;
  {
    // weights of the four profiles, rope (0) to classic (128) to wedge (256)
    const a = fq < 128 ? 0 : 1;
    const t = a ? (fq - 128) * 2 : fq * 2;
    const A = a ? [0, 40, 216, 0] : [0, 0, 56, 200];
    const B = a ? [170, 86, 0, 0] : [0, 40, 216, 0];
    w0 = A[0] + (((B[0] - A[0]) * t) >> 8);
    w1 = A[1] + (((B[1] - A[1]) * t) >> 8);
    w2 = A[2] + (((B[2] - A[2]) * t) >> 8);
    w3 = A[3] + (((B[3] - A[3]) * t) >> 8);
  }
  const rTop = 2560 + 22 * fq, rBot = 410 + ((fq * fq * 2150) >> 16);
  const widen = 256 + ((vsum * 256) >> 10);
  const amp = 60 + ((vsum * 900) >> 10);
  const aw1 = 563 - ((fq * 300) >> 8);
  const aw2 = (aw1 * 154) >> 8;
  const rot1 = st.rot1 >>> 22, rot2 = st.rot2 >>> 22;
  const pitch = (SIN[st.cPt >>> 22] * 90) >> 14;
  const dust = 190 + ((dq * 66) >> 8);
  const yoff = st.scE >>> 26;
  for (let r = 0; r < NR; r++) {
    const P = (w0 * PW0[r] + w1 * PW1[r] + w2 * PW2[r] + w3 * PW3[r]) >> 8;
    let rad = rBot + (((rTop - rBot) * P) >> 16);
    rad = (rad * widen) >> 8;
    const wob = (SIN[((st.cR1 >>> 22) + r * 13) & 1023] * amp + SIN[((st.cR1 >>> 22) * 2 + r * 29 + 300) & 1023] * ((amp * 90) >> 8)) >> 14;
    rad += (wob * (77 + ((RR[r] * 179) >> 8))) >> 8;
    if (rad < 410) rad = 410;
    if (rad > 8192) rad = 8192;
    rq[r] = rad;
    const bow = (lq * 6 * SINPI[r]) >> 14;
    const wig = ((SIN[((st.cW1 >>> 22) + r * 9) & 1023] * aw1 + SIN[((st.cW2 >>> 22) + r * 21) & 1023] * aw2) >> 14) * (51 + ((RR[r] * 205) >> 8)) >> 8;
    xcQ[r] = xTop + (((xG - xTop) * EB[r]) >> 16) + bow + wig;
    ivR[r] = ((127 * 65536) / rad) | 0;
    const sway = (SIN[((st.cSw >>> 22) + r * 7) & 1023] * ((RR[r] * 60) >> 8)) >> 14;
    const pit = (pitch * RR[r]) >> 8;
    ph1[r] = (-(rot1 + sway + pit) * N1) & 1023;
    pu[r] = (-(rot2 + (sway >> 1) + (pit >> 1))) & 1023;
    dmx[r] = (dq * DW[r]) >> 8;
  }

  // ---- sky, cloud, shaft, trees, plain
  const oA = st.scA >>> 26, fA = (st.scA >>> 18) & 255;
  const oB = st.scB >>> 26, fB = (st.scB >>> 18) & 255;
  const xtl = xTop >> 8;
  const lm = 8 + ((fq * 16) >> 8) + ((vsum * 20) >> 10);
  for (let x = 0; x <= W; x++) {
    const k = x > xtl ? x - xtl : xtl - x;
    base[x] = BASE0 + ((LOWER[k > 63 ? 63 : k] * lm) >> 4) + ((TEX[58 * 64 + ((x + oB) & 63)] - 128) >> 4);
  }
  // dust in the air: the low sky and the plain mix toward a brown haze
  for (let y = 0; y < H; y++) {
    const ha = y < 56 ? 0 : (dq * (y < HZ ? ((y - 56) * 150) / 42 | 0 : Math.max(150 - (y - HZ) * 3, 70))) >> 8;
    ROWH[y * 3] = ROWC[y * 3] + (((104 - ROWC[y * 3]) * ha) >> 8);
    ROWH[y * 3 + 1] = ROWC[y * 3 + 1] + (((78 - ROWC[y * 3 + 1]) * ha) >> 8);
    ROWH[y * 3 + 2] = ROWC[y * 3 + 2] + (((58 - ROWC[y * 3 + 2]) * ha) >> 8);
  }
  for (let y = 0; y < H; y++) {
    const ra = (y & 63) * 64, rb = ((y + 29) & 63) * 64;
    if (y >= 68) {
      for (let x = 0, p = y * W * 3; x < W; x++, p += 3) {
        const m = y < HZ ? (TEX[ra + ((x + oA) & 63)] - 128) >> 4 : (TEX[(((y - HZ) * 3) & 63) * 64 + ((x * 2 + 17) & 63)] - 128) >> 4;
        fb[p] = ROWH[y * 3] + m;
        fb[p + 1] = ROWH[y * 3 + 1] + m;
        fb[p + 2] = ROWH[y * 3 + 2] + m;
      }
      continue;
    }
    // the cloud, worked out at every second LED and averaged between
    for (let i = 0; i <= 32; i++) {
      const x = i * 2;
      const q = i * 3;
      const a0 = TEX[ra + ((x + oA) & 63)];
      if (y >= 24 && base[x] - y < -7) {
        const m = (a0 - 128) >> 4;
        cwk[q] = ROWH[y * 3] + m;
        cwk[q + 1] = ROWH[y * 3 + 1] + m;
        cwk[q + 2] = ROWH[y * 3 + 2] + m;
        continue;
      }
      const a1 = TEX[ra + ((x + oA + 1) & 63)];
      const b0 = TEX[rb + ((x + oB) & 63)], b1 = TEX[rb + ((x + oB + 1) & 63)];
      const ta = a0 + (((a1 - a0) * fA) >> 8), tb = b0 + (((b1 - b0) * fB) >> 8);
      let t = (ta * 150 + tb * 106) >> 8;
      t = clampi(128 + (((t - 128) * 3) >> 1), 0, 255);
      const d = base[x] - y + ((t - 128) >> 5);
      let ci = ((t * 30) >> 8) + CB[y];
      if (d < 12) ci -= (12 - d) * 2;
      ci = clampi(ci, 0, 63) * 3;
      let r = CR[ci], g = CR[ci + 1], b = CR[ci + 2];
      if (y >= 24) {
        const a = clampi(128 + d * 40, 0, 255);
        const m = (ta - 128) >> 4;
        const sr = ROWH[y * 3] + m, sg = ROWH[y * 3 + 1] + m, sb = ROWH[y * 3 + 2] + m;
        r = sr + (((r - sr) * a) >> 8);
        g = sg + (((g - sg) * a) >> 8);
        b = sb + (((b - sb) * a) >> 8);
      }
      cwk[q] = r;
      cwk[q + 1] = g;
      cwk[q + 2] = b;
    }
    for (let x = 0, p = y * W * 3; x < W; x++, p += 3) {
      const q = (x >> 1) * 3;
      if (x & 1) {
        fb[p] = (cwk[q] + cwk[q + 3]) >> 1;
        fb[p + 1] = (cwk[q + 1] + cwk[q + 4]) >> 1;
        fb[p + 2] = (cwk[q + 2] + cwk[q + 5]) >> 1;
      } else {
        fb[p] = cwk[q];
        fb[p + 1] = cwk[q + 1];
        fb[p + 2] = cwk[q + 2];
      }
    }
  }
  {
    // the shaft: a slanted pale beam at the right that lights the sky, the trees' backdrop and a patch of plain
    const sw = (SIN[st.cSh >>> 22] * 768) >> 14;
    for (let y = 44; y < H; y++) {
      sxQ[y] = 53 * 256 - (y - 44) * 46 + sw;
      swQ[y] = 768 + (y - 44) * 56;
      swI[y] = ((32 * 65536) / swQ[y]) | 0;
    }
    for (let y = 44; y < H; y++) {
      const sv = y < 70 ? smooth(((y - 44) * 256 / 26) | 0) : y < 114 ? 256 : 256 - ((y - 114) * 14);
      const x0 = Math.max(0, (sxQ[y] - swQ[y]) >> 8), x1 = Math.min(W - 1, (sxQ[y] + swQ[y]) >> 8);
      for (let x = x0; x <= x1; x++) {
        const dd = Math.abs((x << 8) + 128 - sxQ[y]);
        if (dd >= swQ[y]) continue;
        const a = (SHP[(dd * swI[y]) >> 16] * sv) >> 8;
        const p = (y * W + x) * 3;
        fb[p] = Math.min(255, fb[p] + ((a * 70) >> 8));
        fb[p + 1] = Math.min(255, fb[p + 1] + ((a * 68) >> 8));
        fb[p + 2] = Math.min(255, fb[p + 2] + ((a * 48) >> 8));
      }
    }
    for (let x = 0; x < W; x++)
      for (let y = HZ - TREEH[x]; y < HZ; y++) {
        const p = (y * W + x) * 3;
        fb[p] = 46;
        fb[p + 1] = 58;
        fb[p + 2] = 46;
      }
  }
  if (fl8) {
    // lightning in the cloud base, and a little of it on everything
    const amb = fl8 >> 3;
    for (let y = 0; y < H; y++) {
      const ay = (y > st.fy ? y - st.fy : st.fy - y) * 2;
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 3;
        let g = amb;
        if (y < 72) {
          const ax = x > st.fx ? x - st.fx : st.fx - x;
          const dd = (ax > ay ? ax : ay) + ((ax > ay ? ay : ax) >> 1);
          const i = dd * 6 > 255 ? 255 : dd * 6;
          g += (((FLG[i] * fl8) >> 8) * (96 + fb[p + 1])) >> 8;
        }
        if (g > 255) g = 255;
        mix(fb, p, 214, 230, 255, g);
      }
    }
  }

  // ---- debris behind, the funnel, the dust, debris in front
  const np = 14 + ((dq * 18) >> 8);
  pieces(st, false, np);

  const nvis = vsum > 0;
  for (let r = 0; r < NR; r++) {
    const y = YTOP + r;
    const xcq = xcQ[r], rad = rq[r], iv = ivR[r], dm = dmx[r];
    const x0 = Math.max(0, (xcq - rad) >> 8), x1 = Math.min(W - 1, (xcq + rad) >> 8);
    if (nvis) {
      for (let x = x0; x <= x1 + 1; x++) vmod[x] = 0;
      for (let k = 0; k < 4; k++) {
        const vs = st.vs[k];
        if (!vs) continue;
        const th = ((st.vph[k] >>> 22) + r * VTWK[k]) & 1023;
        const sn = SIN[th], cs = SIN[(th + 256) & 1023];
        const rho = VRHO[k] + ((SIN[(((st.vph[(k + 2) & 3] >>> 22) * 3) + k * 200) & 1023] * 26) >> 14);
        const cx = xcq + ((((rad * rho) >> 8) * sn) >> 14);
        const wq = ((rad * 90) >> 8) + 300;
        const am = (((((100 + ((156 * (cs > 0 ? cs : 0)) >> 14)) * vs) >> 8) * VF[r]) >> 8);
        const inw = ((64 * 65536) / wq) | 0;
        const a0 = Math.max(x0, (cx - ((5 * wq) >> 2)) >> 8) & ~1, a1 = Math.min(x1, (cx + ((5 * wq) >> 2)) >> 8);
        for (let x = a0; x <= a1; x += 2) {
          const dd = Math.abs((x << 8) + 256 - cx);
          const i = (dd * inw) >> 16;
          if (i < 128) {
            const m = (KERN[i] * am) >> 8;
            vmod[x] += m;
            vmod[x + 1] += m;
          }
        }
      }
    }
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - xcq;
      if (dx <= -rad || dx >= rad) continue;
      const idx = ((dx * iv) >> 16) + 128;
      const al = (ALPHA[idx] * TOPA[r]) >> 8;
      if (al === 0) continue;
      const an = AS[idx];
      const s1 = STR1[((an * N1 + ph1[r]) & 1023) >> 2];
      const u = (an + pu[r]) & 1023;
      const tr = ((u >> 4) << 6) + ((r + yoff) & 63), n0 = TEX[tr], n1 = TEX[(tr + 64) & 4095];
      const nz = n0 + (((n1 - n0) * ((u & 15) << 4)) >> 8);
      const str = (s1 * 5 + nz * 3) >> 3;
      let sh = (LIGHT[idx] * (16 + ((str * 240) >> 8))) >> 8;
      if (nvis) sh = clampi(sh + vmod[x], 0, 255);
      const pi = (sh >> 1) * 3;
      let cr = PALA[pi], cg = PALA[pi + 1], cb = PALA[pi + 2];
      if (dm) {
        cr += ((PALB[pi] - cr) * dm) >> 8;
        cg += ((PALB[pi + 1] - cg) * dm) >> 8;
        cb += ((PALB[pi + 2] - cb) * dm) >> 8;
      }
      if (flF) {
        cr += ((226 - cr) * flF) >> 8;
        cg += ((238 - cg) * flF) >> 8;
        cb += ((255 - cb) * flF) >> 8;
      }
      const p = (y * W + x) * 3;
      if (al >= 250) {
        fb[p] = cr;
        fb[p + 1] = cg;
        fb[p + 2] = cb;
      } else mix(fb, p, cr, cg, cb, al);
    }
  }

  {
    // the dust skirt, from 30 to 54 rows above the ground to 9 below it
    const hw0 = Math.min(8192, 2304 + 20 * fq + 12 * dq + 8 * vsum);
    const rise = 30 + ((dq * 12) >> 8);
    const dsc = st.scD >>> 26, dfr = (st.scD >>> 18) & 255;
    for (let rr = 0; rr < rise + 10; rr++) {
      const y = YG - rise + rr;
      const r = clampi(y - YTOP, 0, NR - 1);
      let sh, av;
      if (rr <= rise) {
        const t = ((rr * 256) / rise) | 0;
        sh = 56 + ((smooth(t) * 200) >> 8);
        av = rr < 18 ? smooth(((rr * 256) / 18) | 0) : 256;
      } else {
        const t = (((rr - rise) * 256) / 9) | 0;
        sh = 256 - ((t * 110) >> 8);
        av = 256 - ((t * t) >> 8);
      }
      const hw = Math.max((hw0 * sh) >> 8, (rq[r] * 300) >> 8);
      const xcg = xcQ[r];
      const inv = ((255 * 65536) / hw) | 0;
      const x0 = Math.max(0, (xcg - hw) >> 8) & ~1, x1 = Math.min(W - 1, (xcg + hw) >> 8);
      const rl = ((rr * 60) / rise) | 0;
      for (let x = x0; x <= x1; x += 2) {
        const dd = Math.abs((x << 8) + 256 - xcg);
        if (dd >= hw) continue;
        const a = SK[(dd * inv) >> 16];
        const left = x < (xcg >> 8);
        const q = (dd >> 7) + dsc + (left ? 23 : 0);
        const row = ((y * 2 + (left ? 17 : 0)) & 63) * 64;
        const n0 = TEX[row + (q & 63)], n1 = TEX[row + ((q + 1) & 63)];
        const n = n0 + (((n1 - n0) * dfr) >> 8);
        const am = clampi((n - 50) * 2 + (a >> 1), 0, 255);
        let al = (((a * am) >> 8) * av) >> 8;
        al = (al * dust) >> 8;
        if (al === 0) continue;
        const ci = clampi(((n * 3) >> 2) + rl - 20, 0, 63) * 3;
        let cr = DUSTR[ci], cg = DUSTR[ci + 1], cb = DUSTR[ci + 2];
        if (flF) {
          cr += ((226 - cr) * (flF >> 1)) >> 8;
          cg += ((238 - cg) * (flF >> 1)) >> 8;
          cb += ((255 - cb) * (flF >> 1)) >> 8;
        }
        mix(fb, (y * W + x) * 3, cr, cg, cb, al);
        mix(fb, (y * W + x + 1) * 3, cr, cg, cb, al);
      }
    }
  }
  pieces(st, true, np);

  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
}
