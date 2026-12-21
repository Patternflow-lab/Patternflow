// ===== Patternflow pattern =====
// Title:   Opposition Surge
// Family:  opposition
// Idea:    A probe comes down on a rubble-pile asteroid with the Sun behind it and looks at the ground under it, so its own shadow lies in the picture inside a pool of light: round the shadow every stone hides its own shadow and the ground is flat and bright, and away from it each stone leans outward and shows a dark side that points back at the shadow and grows with the distance, while the stone field opens out and turns slowly under the lens as the probe sinks, until it touches, throws up a burst of chips over their own shadows and climbs away to the next place.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the picture Hayabusa2's wide camera took of its own shadow on Ryugu in a patch of brighter ground, from about 80 m up during a descent in 2018, and the footage of its touchdowns in 2019, chips flying out over their own shadows and a dark stain left where it touched (dates and heights from memory, not checked); the opposition effect by shadow hiding, in the form B = 1 + B0 / (1 + tan(a/2) / h) (Hapke, 1986); Lommel-Seeliger shading for a dark surface, which is why a stone's top is as flat as the full Moon; the sizes of the stones a power law as counted on Ryugu and Bennu, the slope from memory; the probe's outline, the colours and the timing are invented; original, pattern round 408
// Round:   408
// ===============================
// @matrix 64x128
// @knobs Sun=-1..1, Stones=0..4, Relief=-1..1, Surge=-1..1
//
// Knob 1: Sun. How far the Sun stands from straight overhead. At -1 it is 4 degrees off, the shadow lies almost under the probe in the middle and every dark side points at it like spokes; at 0, where it opens, 18 degrees, and the shadow goes round the middle a third of the way to the top; at 1, 48 degrees, the lens leans after the shadow to keep it on the panel, the ground under the probe is off the far edge and the whole field leans one way with long shadows.
// Knob 2: Stones. How much rubble lies on the ground. At 0 a dusty plain with a boulder here and there, so the pool of light is plain to see; at 2, where it opens, about half the ground is stone; at 4 the stones are packed edge to edge and stand on one another.
// Knob 3: Relief. How tall the stones stand for their width. At -1 they are flat slabs, hardly a dark side anywhere; at 0 about as tall as they are wide across the middle; at 1 they are pillars that lean far over and trail long shadows.
// Knob 4: Surge. How strongly the ground brightens toward the point opposite the Sun. At -1 there is no surge, only the slow dimming with angle, and the field is evenly lit; near 0, where it opens, the brightness doubles toward the shadow; at 1 the dust is fluffy and the pool is a small hot spot that burns out round the shadow, the rest of the field dim.

const W = 64;
const H = 128;
const F_PX = 64; // the lens: LEDs from the middle to where a ray stands 45 degrees off
const INVF = 1024; // 65536 / F_PX
const NO = 9; // sizes of stone, each half the one before; the two biggest are left out
const K0 = 2;
const DW = [0, 0, 200, 256, 256, 256, 256, 256, 256]; // and the next is a little rarer: the size law has a top
const ZMAX = 10588; // log2 of how much closer the ground comes, Q12: six times
const GROUND = 92; // the dust between the stones; 170 is a stone of plain rock
const HALF = 1 << 17; // half a LED, in the units the edges are measured in
const NC = 30; // chips thrown up at a touch
const CRAFT_YAW = 2300; // how the probe's shadow lies on the panel: the lens is fixed to the probe

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// the whole square root of a number under 2^31, a bit at a time
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// 2 to the power x, x in Q12 below one, as Q16
function exp2q(x) {
  let acc = 729;
  acc = 3637 + ((acc * x) >> 12);
  acc = 15744 + ((acc * x) >> 12);
  acc = 45426 + ((acc * x) >> 12);
  return 65536 + ((acc * x) >> 12);
}

function knot(arr, v) {
  let k = 0;
  while (k + 2 < arr.length && arr[k + 2] <= v) k += 2;
  if (k + 2 >= arr.length) return arr[k + 1];
  const v0 = arr[k];
  const v1 = arr[k + 2];
  return arr[k + 1] + ((((arr[k + 3] - arr[k + 1]) * (v - v0)) / (v1 - v0)) | 0);
}

// a length in the field's units (Q8) to LEDs (Q8) at the scale s (Q12), and back
const toPx = (d, s) => Math.floor((d * s) / 4096);
const unPx = (d, s) => Math.floor((d * 4096) / s);

// Sixteen stones. Each is six half planes: where each faces (a step of the sine table), how far out
// it lies (Q12 of the stone's radius), and the six corners between them (Q12). A stone is kept only
// if all six sides show and no corner pokes far out.
const NSH = 16;
const SANG = new Int32Array(NSH * 6);
const SDD = new Int32Array(NSH * 6);
const SVX = new Int32Array(NSH * 6);
const SVY = new Int32Array(NSH * 6);
{
  let ss = 0x9e3779b9;
  const srnd = () => {
    ss = (Math.imul(ss, 1664525) + 1013904223) >>> 0;
    return ss >>> 8;
  };
  let sh = 0;
  while (sh < NSH) {
    const asp = 140 + (srnd() % 116); // the short axis over the long, Q8
    const phi = srnd() & 1023;
    for (let k = 0; k < 6; k++) {
      const ang = (((k * 1024) / 6) | 0) + (srnd() % 86) - 43;
      const jit = 3100 + (srnd() % 996);
      const c = SIN[(ang - phi + 256) & 1023];
      const s = (SIN[(ang - phi) & 1023] * asp) >> 8;
      SANG[sh * 6 + k] = ang & 1023;
      SDD[sh * 6 + k] = (jit * isqrt(c * c + s * s)) >> 14;
    }
    let ok = true;
    for (let k = 0; k < 6; k++) {
      const k1 = (k + 1) % 6;
      const ax = SIN[(SANG[sh * 6 + k] + 256) & 1023], ay = SIN[SANG[sh * 6 + k]];
      const bx = SIN[(SANG[sh * 6 + k1] + 256) & 1023], by = SIN[SANG[sh * 6 + k1]];
      const det = (ax * by - ay * bx) >> 14;
      if (det < 2000) {
        ok = false;
        break;
      }
      SVX[sh * 6 + k] = ((SDD[sh * 6 + k] * by - SDD[sh * 6 + k1] * ay) / det) | 0;
      SVY[sh * 6 + k] = ((ax * SDD[sh * 6 + k1] - bx * SDD[sh * 6 + k]) / det) | 0;
    }
    for (let k = 0; ok && k < 6; k++) {
      const vx = SVX[sh * 6 + k], vy = SVY[sh * 6 + k];
      if (vx * vx + vy * vy > 5325 * 5325) ok = false;
      for (let j = 0; ok && j < 6; j++) {
        if (j === k || j === (k + 1) % 6) continue;
        const e = ((SIN[(SANG[sh * 6 + j] + 256) & 1023] * vx + SIN[SANG[sh * 6 + j]] * vy) >> 14) - SDD[sh * 6 + j];
        if (e > -120) ok = false;
      }
    }
    if (ok) sh++;
  }
}

// How bright a stone's rock is, by a byte of its hash: 170 is plain rock, a few are dark, a few pale.
const ALB = new Uint8Array(256);
for (let b = 0; b < 256; b++) ALB[b] = b < 20 ? 40 + b : b < 232 ? 118 + ((((b - 20) * 84) / 212) | 0) : 208 + (b - 232) * 2;

// The colours of rock: dust, then seven stones, then a chip.
const TINT = new Int32Array([
  255, 244, 228,
  240, 244, 255,
  255, 250, 242,
  255, 236, 212,
  255, 226, 198,
  255, 255, 252,
  226, 236, 255,
  255, 246, 230,
  255, 252, 244,
]);

// What the panel is given for a level of light: the dim end is lifted, so the far field still shows,
// and past full it stays full.
const TK = [0, 0, 5, 24, 14, 46, 36, 84, 72, 130, 120, 180, 176, 222, 255, 255];
const TONE = new Uint8Array(256);
for (let i = 0; i < 256; i++) TONE[i] = knot(TK, i);
// and that for each colour of rock, by the light on it up to twice full: three bytes
const LUT = new Uint8Array(9 * 512 * 3);
for (let c = 0; c < 9; c++)
  for (let i = 0; i < 512; i++)
    for (let ch = 0; ch < 3; ch++) {
      const v = (i * TINT[c * 3 + ch]) >> 8;
      LUT[(c * 512 + i) * 3 + ch] = TONE[v > 255 ? 255 : v];
    }

// By how far a LED is from the point opposite the Sun (the index is made of the squared distance in
// half LEDs): the tangent of half the angle there (Q12), and the angle in sixteenths of a degree.
const TA2 = new Int32Array(1024);
const DEG = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const d2 = i < 512 ? i * 8 + 4 : 4096 + (i - 512) * 256 + 128;
  const d4 = isqrt(d2 << 6);
  const tn = ((d4 << 8) / F_PX) | 0;
  const sq = isqrt(16777216 + tn * tn);
  const t2 = ((tn << 12) / (4096 + sq)) | 0;
  TA2[i] = t2;
  const at = ((t2 << 12) / (4096 + ((((t2 * t2) >> 12) * 1147) >> 12))) | 0;
  DEG[i] = (at * 1833) >> 12;
}
// The slow dimming with angle: 0.024 magnitudes a degree, Q16.
const PHI = new Int32Array(208);
PHI[0] = 65536;
for (let n = 1; n < 208; n++) PHI[n] = Math.floor((PHI[n - 1] * 64103) / 65536);

// The probe's shadow: boxes by middle and half size, in Q8 of the field's units, and discs.
const CRAFT = [
  0, 0, 158, 218,
  -550, 0, 307, 184,
  550, 0, 307, 184,
  -205, 0, 64, 31,
  205, 0, 64, 31,
  150, 330, 36, 150,
];
const DISCS = [52, -242, 140, 190, 470, 62];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    gk: 99999,
    // where the probe is over the field (Q8), how far down it has come, and the place it is going to
    nwx: 0, nwy: 0, zl: 0,
    sx: 0, sy: 0, fx: 0, fy: 0,
    ph: 1, pt: 0, plen: 1,
    o1: 0, o2: 0, o3: 0, o4: 0, o5: 0,
    // the last touch: where, how long ago, and the chips
    bx: 0, by: 0, tb: -1,
    cvx: new Int32Array(NC), cvy: new Int32Array(NC), cvz: new Int32Array(NC), crr: new Int32Array(NC), cal: new Int32Array(NC), cdl: new Int32Array(NC),
    // this frame
    fr: 0, dr: -1, ya: 0, yb: H - 1,
    s: 4096, nx: 0, ny: 0, ax: 0, ay: 0, dx: 0, dy: -4096, tanI: 0, sinI: 0, dens: 0, rel: 256, rc: 4096, rs: 0, ry: 0,
    V: new Uint8Array(W * H),
    T: new Uint8Array(W * H),
    GN: new Uint16Array(1024),
    // one stone at a time: its six sides and corners, and the planes of the piece being filled
    bnx: new Int32Array(6), bny: new Int32Array(6), bd: new Int32Array(6), bvx: new Int32Array(6), bvy: new Int32Array(6),
    bq: new Int32Array(6), wl: new Int32Array(6),
    pnx: new Int32Array(8), pny: new Int32Array(8), pd: new Int32Array(8), prn: new Int32Array(8), e0: new Int32Array(8),
    pxc: new Int32Array(8), psl: new Int32Array(8), cxc: new Int32Array(8), ab: new Int32Array(8), am: new Int32Array(8),
    IX: new Uint16Array(W * H),
  };
}

// One stone of the field: is it there, and how big (Q8 of the field's units). The rest of it after.
const B = { x: 0, y: 0, hr: 0, rot: 0, sh: 0, alb: 0, tint: 0 };
let SH1 = 0;
let SRR = 0;
function stoneR(ix, iy, k, dens) {
  const h1 = hash(ix, iy, k);
  const g = (((dens * DW[k]) >> 8) - (h1 & 255)) * 6;
  if (g <= 0) return 0;
  const u = (h1 >>> 8) & 255;
  const rr = 60 + ((u * u * 66) >> 16);
  SH1 = h1;
  SRR = rr;
  return (((rr * (32768 >> k)) >> 8) * (g > 256 ? 256 : g)) >> 8;
}
function stoneAt(ix, iy, k) {
  const cell = 32768 >> k;
  const jx = ((SH1 >>> 16) & 255) - 128;
  const jy = ((SH1 >>> 24) & 255) - 128;
  B.x = ix * cell + (((128 + ((jx * (256 - 2 * SRR)) >> 8)) * cell) >> 8);
  B.y = iy * cell + (((128 + ((jy * (256 - 2 * SRR)) >> 8)) * cell) >> 8);
  const h2 = hash(ix, iy, k + 16);
  B.rot = (h2 & 255) << 2;
  B.sh = (h2 >>> 8) & 15;
  B.hr = 80 + ((((h2 >>> 12) & 255) * 240) >> 8);
  B.alb = ALB[(h2 >>> 20) & 255];
  B.tint = 1 + (((h2 >>> 28) * 7) >> 4);
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.sx = ((rnd() & 0xfffff) - 0x80000) << 4;
  st.sy = ((rnd() & 0xfffff) - 0x80000) << 4;
  st.dens = 128;
  pick(st);
  st.nwx = st.fx;
  st.nwy = st.fy;
  st.sx = st.fx;
  st.sy = st.fy;
  st.o1 = rnd();
  st.o2 = rnd();
  st.o3 = rnd();
  st.o4 = rnd();
  st.o5 = rnd();
  st.ph = 1;
  st.plen = 30000;
  st.pt = 9000;
  st.built = true;
}

function gains(st, k4) {
  // how much the surge adds at the point itself, and how wide it is, Q12
  const b0 = k4 < 0 ? ((4096 + k4) * 5325) >> 12 : 5325 + ((k4 * 7800) >> 12);
  const hs = k4 < 0 ? 348 + ((-k4 * 200) >> 12) : 348 - ((k4 * 210) >> 12);
  // and how steeply the ground dims with the angle after that, Q8: dust that stands in towers hides
  // more of itself in its own shadows than dust that is packed flat
  const steep = k4 < 0 ? 256 + ((k4 * 170) >> 12) : 256 + ((k4 * 300) >> 12);
  // the whole of it is set so the pool goes over full and no further
  const norm = 4096 + ((b0 * 1640) >> 12);
  for (let i = 0; i < 1024; i++) {
    const surge = 4096 + (((b0 << 12) / (4096 + (((TA2[i] << 12) / hs) | 0))) | 0);
    const dg = ((DEG[i] > 1500 ? 1500 : DEG[i]) * steep) >> 8;
    const n = dg >> 4;
    const f = dg & 15;
    const phi = PHI[n] + (((PHI[n + 1] - PHI[n]) * f) >> 4);
    const g = ((((phi >> 4) * surge) / norm) | 0) >> 4; // Q8
    st.GN[i] = g > 512 ? 512 : g;
  }
}

// the stones round a place in the field: how far it is to the nearest of the big ones
function clearance(st, cx, cy) {
  let clear = 1 << 30;
  for (let k = K0; k <= 5; k++) {
    const sh = 15 - k;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const r = stoneR((cx >> sh) + i, (cy >> sh) + j, k, st.dens);
        if (r === 0) continue;
        stoneAt((cx >> sh) + i, (cy >> sh) + j, k);
        const ex = (B.x - cx) >> 4, ey = (B.y - cy) >> 4;
        const d = (isqrt(ex * ex + ey * ey) << 4) - r;
        if (d < clear) clear = d;
      }
  }
  return clear;
}

// the next place to come down: a hop away, clear of the big stones
function pick(st) {
  let best = -(1 << 30), bx = 0, by = 0;
  for (let c = 0; c < 10; c++) {
    const ang = rnd() & 65535;
    const len = 150 + (rnd() % 170);
    const cx = st.sx + ((cos16(ang) * len) >> 6);
    const cy = st.sy + ((sin16(ang) * len) >> 6);
    const clear = clearance(st, cx, cy);
    if (clear > best) {
      best = clear;
      bx = cx;
      by = cy;
    }
    if (clear > 420) break;
  }
  st.fx = bx;
  st.fy = by;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  st.fr = (st.fr + 1) & 0xffffff;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (st.k4s !== st.gk) {
    st.gk = st.k4s;
    gains(st, st.k4s);
  }
  st.o1 = (st.o1 + ms * 14317) >>> 0;
  st.o2 = (st.o2 + ms * 70409) >>> 0;
  st.o3 = (st.o3 + ms * 30034) >>> 0;
  st.o4 = (st.o4 + ms * 52891) >>> 0;
  st.o5 = (st.o5 + ms * 91127) >>> 0;

  st.dens = 30 + ((st.k2s * 55) >> 10);
  st.rel = st.k3s < 0 ? 256 + ((st.k3s * 205) >> 12) : 256 + ((st.k3s * 300) >> 12);

  // the way down and back up: across, down, hang, touch, up
  if (st.tb >= 0) {
    st.tb += ms;
    if (st.tb > 16000) st.tb = -1;
  }
  st.pt += ms;
  if (st.pt >= st.plen) {
    st.pt = 0;
    st.ph = st.ph === 4 ? 0 : st.ph + 1;
    if (st.ph === 0) {
      st.sx = st.nwx;
      st.sy = st.nwy;
      pick(st);
      st.plen = 5000 + (rnd() % 3500);
    } else if (st.ph === 1) st.plen = 26000 + (rnd() % 12000);
    else if (st.ph === 2) st.plen = 1300 + (rnd() % 1200);
    else if (st.ph === 3) {
      st.plen = 1100;
      st.tb = 0;
      st.bx = st.nwx;
      st.by = st.nwy;
      for (let i = 0; i < NC; i++) {
        const ang = rnd() & 65535;
        const v = 500 + (rnd() % 3300);
        st.cvx[i] = (cos16(ang) * v) >> 14;
        st.cvy[i] = (sin16(ang) * v) >> 14;
        st.cvz[i] = 300 + (rnd() % 2600);
        const u = rnd() & 255;
        st.crr[i] = 30 + ((u * u * 110) >> 16);
        st.cal[i] = 120 + (rnd() % 100);
        st.cdl[i] = rnd() % 700;
      }
    } else st.plen = 5200 + (rnd() % 1800);
  }
  const u = ((st.pt << 12) / st.plen) | 0; // Q12
  const smi = (((u * u) >> 12) * (12288 - 2 * u)) >> 12; // smoothstep, Q12
  if (st.ph === 0) {
    st.zl = 0;
    st.nwx = st.sx + ((((st.fx - st.sx) >> 4) * smi) >> 8);
    st.nwy = st.sy + ((((st.fy - st.sy) >> 4) * smi) >> 8);
  } else if (st.ph === 1) {
    // down in two stages: slow, fast, slow, fast, slow
    const wob = (sin16((u << 5) & 65535) * 228) >> 14;
    let g = u - wob;
    g = g < 0 ? 0 : g > 4096 ? 4096 : g;
    st.zl = (ZMAX * g) >> 12;
  } else if (st.ph === 2) st.zl = ZMAX;
  else if (st.ph === 3) st.zl = ZMAX + ((sin16(u << 3) * 560) >> 14);
  else st.zl = (ZMAX * (4096 - smi)) >> 12;

  st.s = (exp2q(st.zl & 4095) << (st.zl >> 12)) >> 4;

  // the Sun: its height by the knob. The probe turns about its own axis as it works, once in five
  // minutes, and the ground and the Sun's bearing go round the panel with it
  const tI = st.k1s < 0 ? 1331 + ((st.k1s * 1045) >> 12) : 1331 + ((st.k1s * 3219) >> 12);
  st.tanI = tI;
  st.sinI = ((tI << 12) / isqrt(16777216 + tI * tI)) | 0;
  const an = (F_PX * tI) >> 4; // from under the probe to its shadow, Q8 LEDs
  const turn = st.o1 >>> 16;
  st.rc = cos16(turn) >> 2;
  st.rs = sin16(turn) >> 2;
  st.ry = turn >> 6;
  st.dx = st.rs;
  st.dy = -st.rc;
  // the probe hangs a little unsteady, less so near the ground
  const steady = 4096 - ((((st.zl > ZMAX ? ZMAX : st.zl) * 3300) / ZMAX) | 0);
  const wx = (((sin16(st.o3 >>> 16) * 5 + sin16(st.o5 >>> 16) * 2) >> 8) * steady) >> 12;
  const wy = (((sin16(st.o4 >>> 16) * 6 + cos16(st.o5 >>> 16) * 2) >> 8) * steady) >> 12;
  const mx = 32 * 256 + wx, my = 64 * 256 + wy;
  // the lens looks straight down, so the ground under the probe is the middle of the panel and the
  // shadow goes round it; with the Sun low the lens leans after the shadow, to keep it ten LEDs in
  let hx = (st.dx * an) >> 12, hy = (st.dy * an) >> 12;
  const lx = hx < 0 ? -hx : hx, ly = hy < 0 ? -hy : hy;
  let fit = 4096;
  if (lx > 5632) fit = (23068672 / lx) | 0;
  if (ly > 13312 && ((54525952 / ly) | 0) < fit) fit = (54525952 / ly) | 0;
  hx = (hx * fit) >> 12;
  hy = (hy * fit) >> 12;
  st.ax = mx + hx;
  st.ay = my + hy;
  st.nx = st.ax - ((st.dx * an) >> 12);
  st.ny = st.ay - ((st.dy * an) >> 12);
}

// A piece with straight sides, np of them, each a half plane about (ox, oy) in Q6 LEDs: every LED
// inside is shaded (mode 0) or painted val with the colour tint (mode 1), as far as it is covered.
// Each row finds where it runs clear inside and fills that; only the LEDs at its two ends are asked
// how far inside they are, and only about the sides that cut there.
function poly(st, np, ox, oy, x0, x1, y0, y1, mode, val, tint, alpha) {
  const V = st.V, T = st.T, pnx = st.pnx, pny = st.pny, pd = st.pd, prn = st.prn, er = st.e0, pxc = st.pxc, psl = st.psl, cxc = st.cxc, ab = st.ab, am = st.am;
  if (x0 < 0) x0 = 0;
  if (y0 < st.ya) y0 = st.ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > st.yb) y1 = st.yb;
  if (x0 > x1 || y0 > y1) return;
  const full = alpha >= 256;
  const span = x1 - x0;
  const px0 = (x0 << 6) + 32 - ox, py0 = (y0 << 6) + 32 - oy;
  // each side: how far the row's first LED is outside it, where it crosses the row (Q12 LEDs from
  // x0), and how far that moves from one row to the next
  for (let k = 0; k < np; k++) {
    const e = pnx[k] * px0 + pny[k] * py0 - pd[k];
    er[k] = e;
    const nx = pnx[k];
    if (nx > 31 || nx < -31) {
      const rn = (16777216 / nx) | 0;
      prn[k] = rn;
      let xc = -Math.floor((e * rn) / 262144);
      if (xc > 1 << 27) xc = 1 << 27;
      else if (xc < -(1 << 27)) xc = -(1 << 27);
      pxc[k] = xc;
      psl[k] = -Math.floor((pny[k] * 64 * rn) / 262144);
    } else prn[k] = 0;
  }
  for (let y = y0; y <= y1; y++) {
    let lo = -(1 << 29), hi = 1 << 29, ilo = lo, ihi = hi, none = false, solid = true;
    for (let k = 0; k < np; k++) {
      const rn = prn[k];
      if (rn > 0) {
        const xc = pxc[k], hw = rn >> 1;
        pxc[k] = xc + psl[k];
        cxc[k] = xc;
        if (xc + hw < hi) hi = xc + hw;
        if (xc - hw < ihi) ihi = xc - hw;
      } else if (rn < 0) {
        const xc = pxc[k], hw = -rn >> 1;
        pxc[k] = xc + psl[k];
        cxc[k] = xc;
        if (xc - hw > lo) lo = xc - hw;
        if (xc + hw > ilo) ilo = xc + hw;
      } else {
        const e = er[k], eb = e + pnx[k] * 64 * span;
        er[k] = e + (pny[k] << 6);
        cxc[k] = e;
        if ((e < eb ? e : eb) >= HALF) none = true;
        else if ((e < eb ? eb : e) > -HALF) solid = false;
      }
    }
    let xa = (lo >> 12) + 1, xb = hi >> 12;
    if (xa < 0) xa = 0;
    if (xb > span) xb = span;
    if (none || xa > xb) continue;
    let ia = 1, ib = 0;
    if (solid) {
      ia = (ilo >> 12) + 1;
      ib = ihi >> 12;
      if (ia < xa) ia = xa;
      if (ib > xb) ib = xb;
    }
    // the sides that cut somewhere between xa and xb, each as a line in x; the rest are clear here
    let na = 0;
    for (let k = 0; k < np; k++) {
      const rn = prn[k];
      if (rn === 0) {
        ab[na] = cxc[k];
        am[na++] = pnx[k] << 6;
      } else if (rn > 0 ? cxc[k] - (rn >> 1) < xb << 12 : cxc[k] + (-rn >> 1) > xa << 12) {
        ab[na] = -((pnx[k] * cxc[k]) >> 6);
        am[na++] = pnx[k] << 6;
      }
    }
    const row = y * W + x0;
    for (let x = xa; x <= xb; x++) {
      if (x === ia && ib >= ia) {
        if (mode === 0) {
          if (full) V.fill(0, row + ia, row + ib + 1);
          else for (let c = row + ia; c <= row + ib; c++) V[c] = (V[c] * (256 - alpha)) >> 8;
        } else if (full) {
          V.fill(val, row + ia, row + ib + 1);
          T.fill(tint, row + ia, row + ib + 1);
        } else
          for (let c = row + ia; c <= row + ib; c++) {
            V[c] += ((val - V[c]) * alpha) >> 8;
            if (alpha >= 128) T[c] = tint;
          }
        x = ib;
        continue;
      }
      let m = -(1 << 30);
      for (let j = 0; j < na; j++) {
        const e = ab[j] + am[j] * x;
        if (e > m) m = e;
      }
      if (m >= HALF) continue;
      let cov = m <= -HALF ? 256 : (HALF - m) >> 10;
      if (!full) cov = (cov * alpha) >> 8;
      const c = row + x;
      if (mode === 0) V[c] = (V[c] * (256 - cov)) >> 8;
      else {
        V[c] += ((val - V[c]) * cov) >> 8;
        if (cov >= 128) T[c] = tint;
      }
    }
  }
}

// The same for a small piece of six sides, or eight: every LED of its box is asked about all of
// them, which is less work than finding the runs when a row is a handful of LEDs.
function hexa(st, np, ox, oy, x0, x1, y0, y1, mode, val, tint, alpha) {
  const V = st.V, T = st.T, pnx = st.pnx, pny = st.pny, pd = st.pd;
  if (x0 < 0) x0 = 0;
  if (y0 < st.ya) y0 = st.ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > st.yb) y1 = st.yb;
  if (x0 > x1 || y0 > y1) return;
  const px0 = (x0 << 6) + 32 - ox, py0 = (y0 << 6) + 32 - oy;
  const s0 = pnx[0] << 6, s1 = pnx[1] << 6, s2 = pnx[2] << 6, s3 = pnx[3] << 6, s4 = pnx[4] << 6, s5 = pnx[5] << 6;
  let r0 = pnx[0] * px0 + pny[0] * py0 - pd[0], r1 = pnx[1] * px0 + pny[1] * py0 - pd[1], r2 = pnx[2] * px0 + pny[2] * py0 - pd[2];
  let r3 = pnx[3] * px0 + pny[3] * py0 - pd[3], r4 = pnx[4] * px0 + pny[4] * py0 - pd[4], r5 = pnx[5] * px0 + pny[5] * py0 - pd[5];
  const eight = np === 8;
  const s6 = eight ? pnx[6] << 6 : 0, s7 = eight ? pnx[7] << 6 : 0;
  let r6 = eight ? pnx[6] * px0 + pny[6] * py0 - pd[6] : 0, r7 = eight ? pnx[7] * px0 + pny[7] * py0 - pd[7] : 0;
  const full = alpha >= 256;
  for (let y = y0; y <= y1; y++) {
    let e0 = r0, e1 = r1, e2 = r2, e3 = r3, e4 = r4, e5 = r5, e6 = r6, e7 = r7;
    let c = y * W + x0;
    for (let x = x0; x <= x1; x++, c++) {
      let m = e0 > e1 ? e0 : e1;
      if (e2 > m) m = e2;
      if (e3 > m) m = e3;
      if (e4 > m) m = e4;
      if (e5 > m) m = e5;
      e0 += s0;
      e1 += s1;
      e2 += s2;
      e3 += s3;
      e4 += s4;
      e5 += s5;
      if (eight) {
        if (e6 > m) m = e6;
        if (e7 > m) m = e7;
        e6 += s6;
        e7 += s7;
      }
      if (m >= HALF) continue;
      let cov = m <= -HALF ? 256 : (HALF - m) >> 10;
      if (!full) cov = (cov * alpha) >> 8;
      if (mode === 0) V[c] = (V[c] * (256 - cov)) >> 8;
      else {
        V[c] += ((val - V[c]) * cov) >> 8;
        if (cov >= 128) T[c] = tint;
      }
    }
    if (eight) {
      r6 += pny[6] << 6;
      r7 += pny[7] << 6;
    }
    r0 += pny[0] << 6;
    r1 += pny[1] << 6;
    r2 += pny[2] << 6;
    r3 += pny[3] << 6;
    r4 += pny[4] << 6;
    r5 += pny[5] << 6;
  }
}

// A round piece, middle and radius in Q6 LEDs.
function disc(st, mx, my, r, mode, val, tint, alpha) {
  if (r < 10 || r > 4000 || mx < -10000 || mx > 14000 || my < -10000 || my > 18000) return;
  const V = st.V, T = st.T;
  const inv = (1048576 / r) | 0;
  let x0 = (mx - r - 32) >> 6, x1 = (mx + r + 32) >> 6, y0 = (my - r - 32) >> 6, y1 = (my + r + 32) >> 6;
  if (x0 < 0) x0 = 0;
  if (y0 < st.ya) y0 = st.ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > st.yb) y1 = st.yb;
  for (let y = y0; y <= y1; y++) {
    const py = (y << 6) + 32 - my;
    let c = y * W + x0;
    for (let x = x0; x <= x1; x++, c++) {
      const px = (x << 6) + 32 - mx;
      let cov = 128 + ((((r * r - px * px - py * py) >> 4) * inv) >> 15);
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      if (mode === 0) V[c] = (V[c] * (256 - cov)) >> 8;
      else {
        V[c] += ((val - V[c]) * cov) >> 8;
        if (cov >= 128) T[c] = tint;
      }
    }
  }
}

// A chip in the air: the outline of a stone, turning as it flies. Middle and radius in Q6 LEDs.
function chip(st, mx, my, r, sh, rot, mode, val, alpha) {
  if (r < 10 || r > 2400 || mx < -10000 || mx > 14000 || my < -10000 || my > 18000) return;
  const pnx = st.pnx, pny = st.pny, pd = st.pd;
  for (let k = 0; k < 6; k++) {
    const a = (SANG[sh * 6 + k] + rot) & 1023;
    pnx[k] = SIN[(a + 256) & 1023] >> 2;
    pny[k] = SIN[a] >> 2;
    pd[k] = SDD[sh * 6 + k] * r;
  }
  const e = r + (r >> 1) + 32;
  if (r < 320) hexa(st, 6, mx, my, (mx - e) >> 6, (mx + e) >> 6, (my - e) >> 6, (my + e) >> 6, mode, val, 8, alpha);
  else poly(st, 6, mx, my, (mx - e) >> 6, (mx + e) >> 6, (my - e) >> 6, (my + e) >> 6, mode, val, 8, alpha);
}

// A stone's shadow: its foot swept along the way the light goes, as far as (wx, wy) in Q6 LEDs.
function sweep(st, small, cx6, cy6, minx, maxx, miny, maxy, wx, wy, alpha) {
  const bnx = st.bnx, bny = st.bny, bd = st.bd, bvx = st.bvx, bvy = st.bvy, pnx = st.pnx, pny = st.pny, pd = st.pd;
  const mx = -st.dy, my = st.dx;
  let m1 = -(1 << 30), m2 = -(1 << 30);
  for (let k = 0; k < 6; k++) {
    const p = mx * bvx[k] + my * bvy[k];
    if (p > m1) m1 = p;
    if (-p > m2) m2 = -p;
    const nw = bnx[k] * wx + bny[k] * wy;
    pnx[k] = bnx[k];
    pny[k] = bny[k];
    pd[k] = bd[k] + (nw > 0 ? nw : 0);
  }
  pnx[6] = mx;
  pny[6] = my;
  pd[6] = m1;
  pnx[7] = -mx;
  pny[7] = -my;
  pd[7] = m2;
  const x0 = (cx6 + minx + (wx < 0 ? wx : 0) - 32) >> 6, x1 = (cx6 + maxx + (wx > 0 ? wx : 0) + 32) >> 6;
  const y0 = (cy6 + miny + (wy < 0 ? wy : 0) - 32) >> 6, y1 = (cy6 + maxy + (wy > 0 ? wy : 0) + 32) >> 6;
  if (small) hexa(st, 8, cx6, cy6, x0, x1, y0, y1, 0, 0, 0, alpha);
  else poly(st, 8, cx6, cy6, x0, x1, y0, y1, 0, 0, 0, alpha);
}

// One stone onto the field: its shadow, then the sides you can see, then its top.
// (cx, cy) its middle, R its radius and Hp its height, all Q8 LEDs.
function drawStone(st, cx, cy, R, Hp, rot, sh, alb, tint, alpha) {
  const bnx = st.bnx, bny = st.bny, bd = st.bd, bvx = st.bvx, bvy = st.bvy, bq = st.bq, wl = st.wl;
  const pnx = st.pnx, pny = st.pny, pd = st.pd;
  const cx6 = cx >> 2, cy6 = cy >> 2, R6 = R >> 2;
  const cr = SIN[(rot + 256) & 1023], sr = SIN[rot];
  let minx = 1 << 30, maxx = -(1 << 30), miny = 1 << 30, maxy = -(1 << 30);
  for (let k = 0; k < 6; k++) {
    const a = (SANG[sh * 6 + k] + rot) & 1023;
    bnx[k] = SIN[(a + 256) & 1023] >> 2;
    bny[k] = SIN[a] >> 2;
    bd[k] = SDD[sh * 6 + k] * R6;
    const vx = (((SVX[sh * 6 + k] * cr - SVY[sh * 6 + k] * sr) >> 14) * R6) >> 12;
    const vy = (((SVX[sh * 6 + k] * sr + SVY[sh * 6 + k] * cr) >> 14) * R6) >> 12;
    bvx[k] = vx;
    bvy[k] = vy;
    if (vx < minx) minx = vx;
    if (vx > maxx) maxx = vx;
    if (vy < miny) miny = vy;
    if (vy > maxy) maxy = vy;
  }

  // how far the shadow reaches, and how far the top leans from under the probe, Q6 LEDs
  const wlen = (st.tanI * Hp) >> 14; // Q6
  const wx = (st.dx * wlen) >> 12, wy = (st.dy * wlen) >> 12;
  const hrel = (Hp * INVF) >> 8;
  const qx = Math.floor(((cx - st.nx) * hrel) / 65536) >> 2;
  const qy = Math.floor(((cy - st.ny) * hrel) / 65536) >> 2;
  // how dark its shadow lies: not at all within six LEDs of the point opposite the Sun, where the
  // stone hides it, and black from thirty-six
  const ddx = (cx - st.ax) >> 4, ddy = (cy - st.ay) >> 4;
  const dd2 = ddx * ddx + ddy * ddy;
  let sa = dd2 >= 331776 ? 256 : dd2 <= 9216 ? 0 : (((isqrt(dd2) - 96) * 8) / 15) | 0;
  sa = (sa * alpha) >> 8;
  if (R6 < 320) {
    // a small stone: its shadow, and its top over that
    const ex = wx - qx, ey = wy - qy;
    const e2 = ex * ex + ey * ey;
    if (sa > 0 && e2 >= 676) {
      if (e2 * 16 <= R6 * R6 * 25) {
        // a short one is the outline again where the shadow ends
        for (let k = 0; k < 6; k++) {
          pnx[k] = bnx[k];
          pny[k] = bny[k];
          pd[k] = bd[k] + bnx[k] * wx + bny[k] * wy;
        }
        hexa(st, 6, cx6, cy6, (cx6 + minx + wx - 32) >> 6, (cx6 + maxx + wx + 32) >> 6, (cy6 + miny + wy - 32) >> 6, (cy6 + maxy + wy + 32) >> 6, 0, 0, 0, sa);
      } else sweep(st, true, cx6, cy6, minx, maxx, miny, maxy, wx, wy, sa);
    }
    for (let k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k] + bnx[k] * qx + bny[k] * qy;
    }
    hexa(st, 6, cx6, cy6, (cx6 + minx + qx - 32) >> 6, (cx6 + maxx + qx + 32) >> 6, (cy6 + miny + qy - 32) >> 6, (cy6 + maxy + qy + 32) >> 6, 1, alb, tint, alpha);
    return;
  }

  if (sa > 0 && wlen >= 26) sweep(st, false, cx6, cy6, minx, maxx, miny, maxy, wx, wy, sa);

  // the way it leans
  let ux = cx - st.nx, uy = cy - st.ny;
  while (ux > 16383 || ux < -16383 || uy > 16383 || uy < -16383) {
    ux >>= 1;
    uy >>= 1;
  }
  const ulen = isqrt(ux * ux + uy * uy);
  if (qx * qx + qy * qy >= 400 && ulen > 0) {
    const hx = ((ux * 4096) / ulen) | 0, hy = ((uy * 4096) / ulen) | 0;
    const mx = -hy, my = hx;
    // each side you can see by the light on it over the light that comes back: a side that faces the
    // Sun as squarely as it faces you is as bright as the top, a side turned from the Sun is black
    let dn = cx - st.nx, dm = cy - st.ny;
    dn = dn < 0 ? -dn : dn;
    dm = dm < 0 ? -dm : dm;
    let d4 = dn > 300000 || dm > 300000 ? 32000 : isqrt((dn >> 4) * (dn >> 4) + (dm >> 4) * (dm >> 4));
    if (d4 > 32000) d4 = 32000;
    const sinE = ((d4 << 12) / isqrt(d4 * d4 + F_PX * F_PX * 256)) | 0;
    for (let k = 0; k < 6; k++) {
      const f = (bnx[k] * hx + bny[k] * hy) >> 12; // toward the lean, Q12
      bq[k] = bnx[k] * qx + bny[k] * qy;
      if (f >= 0) {
        wl[k] = -1;
        continue;
      }
      const mu = (-f * sinE) >> 12;
      let mu0 = -(bnx[k] * st.dx + bny[k] * st.dy) >> 12;
      mu0 = mu0 <= 0 ? 0 : (mu0 * st.sinI) >> 12;
      let l = mu0 === 0 ? 0 : ((512 * mu0) / (mu0 + mu)) | 0;
      if (l > 400) l = 400;
      l = (alb * l) >> 8;
      wl[k] = l > 255 ? 255 : l;
    }
    for (let k = 0; k < 6; k++) {
        if (wl[k] < 0) continue;
        // this side: from its edge of the foot to the same edge of the top
        const ka = (k + 5) % 6, kb = (k + 1) % 6;
        const pa = mx * bvx[ka] + my * bvy[ka], pb = mx * bvx[k] + my * bvy[k];
        pnx[0] = bnx[k];
        pny[0] = bny[k];
        pd[0] = bd[k];
        pnx[1] = -bnx[k];
        pny[1] = -bny[k];
        pd[1] = -(bd[k] + bq[k]);
        pnx[2] = mx;
        pny[2] = my;
        pnx[3] = -mx;
        pny[3] = -my;
        // where it meets the next side the two overlap by half a LED, so no seam shows
        if (pa > pb) {
          pd[2] = pa + (wl[ka] >= 0 ? HALF : 0);
          pd[3] = -pb + (wl[kb] >= 0 ? HALF : 0);
        } else {
          pd[2] = pb + (wl[kb] >= 0 ? HALF : 0);
          pd[3] = -pa + (wl[ka] >= 0 ? HALF : 0);
        }
        let ex0 = bvx[ka] < bvx[k] ? bvx[ka] : bvx[k], ex1 = bvx[ka] < bvx[k] ? bvx[k] : bvx[ka];
        let ey0 = bvy[ka] < bvy[k] ? bvy[ka] : bvy[k], ey1 = bvy[ka] < bvy[k] ? bvy[k] : bvy[ka];
        if (qx < 0) ex0 += qx;
        else ex1 += qx;
        if (qy < 0) ey0 += qy;
        else ey1 += qy;
        poly(st, 4, cx6, cy6, (cx6 + ex0 - 64) >> 6, (cx6 + ex1 + 64) >> 6, (cy6 + ey0 - 64) >> 6, (cy6 + ey1 + 64) >> 6, 1, wl[k], tint, alpha);
      }
    for (let k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k] + bq[k];
    }
    poly(st, 6, cx6, cy6, (cx6 + minx + qx - 32) >> 6, (cx6 + maxx + qx + 32) >> 6, (cy6 + miny + qy - 32) >> 6, (cy6 + maxy + qy + 32) >> 6, 1, alb, tint, alpha);
  } else {
    for (let k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k];
    }
    poly(st, 6, cx6, cy6, (cx6 + minx - 32) >> 6, (cx6 + maxx + 32) >> 6, (cy6 + miny - 32) >> 6, (cy6 + maxy + 32) >> 6, 1, alb, tint, alpha);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const V = st.V, T = st.T;
  // A frame draws the field afresh in one quarter of the panel, in turn, and leaves the rest as the
  // frames before drew it. While the probe touches and climbs the ground moves fast, and it is a half,
  // unless the stones lie thick. The first frame, and any frame after one that was not drawn, draws
  // it all.
  const both = st.fr - st.dr !== 1 && st.fr !== st.dr;
  st.dr = st.fr;
  if (both) {
    st.ya = 0;
    st.yb = H - 1;
  } else if (st.dens > 170 || st.ph < 3) {
    st.ya = (st.fr & 3) << 5;
    st.yb = st.ya + 31;
  } else {
    st.ya = (st.fr & 1) << 6;
    st.yb = st.ya + 63;
  }
  V.fill(GROUND, st.ya * W, (st.yb + 1) * W);
  T.fill(0, st.ya * W, (st.yb + 1) * W);
  const s = st.s;
  // the field under the part being drawn: its four corners turned back into the field
  const rc = st.rc, rsn = st.rs;
  let wx0 = 1 << 30, wx1 = -(1 << 30), wy0 = 1 << 30, wy1 = -(1 << 30);
  for (let i = 0; i < 4; i++) {
    const ux = unPx((i & 1 ? W * 256 : 0) - st.nx, s), uy = unPx((i & 2 ? (st.yb + 1) * 256 : st.ya * 256) - st.ny, s);
    const px = st.nwx + ((ux * rc + uy * rsn) >> 12), py = st.nwy + ((uy * rc - ux * rsn) >> 12);
    if (px < wx0) wx0 = px;
    if (px > wx1) wx1 = px;
    if (py < wy0) wy0 = py;
    if (py > wy1) wy1 = py;
  }
  // no stone stands higher than this, or the probe could not come down beside it
  const cap = (((820 * st.rel) >> 8) * (s >> 4)) >> 8;
  // the stones, the smallest first, so a big one stands on the small ones round it
  for (let k = NO - 1; k >= K0; k--) {
    const sh = 15 - k;
    if ((((32768 >> k) * (s >> 4)) >> 8) < 1113) continue; // none of this size is four LEDs across yet
    const ix0 = (wx0 >> sh) - 1, ix1 = (wx1 >> sh) + 1, iy0 = (wy0 >> sh) - 1, iy1 = (wy1 >> sh) + 1;
    for (let iy = iy0; iy <= iy1; iy++)
      for (let ix = ix0; ix <= ix1; ix++) {
        const r = stoneR(ix, iy, k, st.dens);
        if (r === 0) continue;
        const R = (r * (s >> 4)) >> 8;
        if (R < 512) continue;
        stoneAt(ix, iy, k);
        const ex = B.x - st.nwx, ey = B.y - st.nwy;
        const cx = st.nx + toPx((ex * rc - ey * rsn) >> 12, s);
        const cy = st.ny + toPx((ex * rsn + ey * rc) >> 12, s);
        let Hp = (((R * B.hr) >> 8) * st.rel) >> 8;
        if (Hp > cap) Hp = cap;
        // not one that lies clear of the part being drawn
        const ext = ((R * 22) >> 4) + (Hp << 1) + 256;
        if (cx + ext < 0 || cx - ext > W * 256 || cy + ext < st.ya * 256 || cy - ext > (st.yb + 1) * 256) continue;
        // a stone comes into sight faint, two LEDs in radius, and fills in as it grows
        drawStone(st, cx, cy, R, Hp, (B.rot + st.ry) & 1023, B.sh, B.alb, B.tint, R >= 704 ? 256 : ((R - 512) * 4) / 3 | 0);
      }
  }
  if (st.tb >= 0) {
    // where it touched, the dust is turned over and dark
    const tx = st.bx - st.nwx, ty = st.by - st.nwy;
    const mx = (st.nx + toPx((tx * rc - ty * rsn) >> 12, s)) >> 2, my = (st.ny + toPx((tx * rsn + ty * rc) >> 12, s)) >> 2;
    const grow = st.tb > 900 ? 256 : ((st.tb * 256) / 900) | 0;
    for (let i = 0; i < 3; i++) disc(st, mx, my, ((((900 + i * 420) * grow) >> 8) * (s >> 4)) >> 10, 0, 0, 0, 64);
    // the chips: each one's shadow on the ground, then the chip, nearer the lens than the ground is
    const A = (94371840 / s) | 0; // how high the probe is, Q8 of the field's units
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < NC; i++) {
        const tt = st.tb - st.cdl[i];
        if (tt <= 0) continue;
        const h = ((st.cvz[i] * tt) / 1000) | 0;
        if (h * 5 >= A * 4) continue;
        const gx = st.bx - st.nwx + (((st.cvx[i] * tt) / 1000) | 0), gy = st.by - st.nwy + (((st.cvy[i] * tt) / 1000) | 0);
        const rp = (st.crr[i] * (s >> 4)) >> 8;
        const rot = (i * 97 + (((tt * (i & 1 ? 37 : -29)) >> 6)) + st.ry) & 1023;
        if (pass === 0) {
          // its shadow lies up the field from under it, by its height
          const fy = gy - ((st.tanI * h) >> 12);
          chip(st, (st.nx + toPx((gx * rc - fy * rsn) >> 12, s)) >> 2, (st.ny + toPx((gx * rsn + fy * rc) >> 12, s)) >> 2, rp >> 2, i & 15, rot, 0, 0, 230 - (((h * 200) / A) | 0));
        } else {
          const mag = ((A << 8) / (A - h)) | 0;
          // it shows a brighter and a duller face in turn
          const face = st.cal[i] + ((sin16((tt * (40 + (i & 7) * 9) + i * 9000) & 65535) * 28) >> 14);
          chip(st, (st.nx + ((toPx((gx * rc - gy * rsn) >> 12, s) * mag) >> 8)) >> 2, (st.ny + ((toPx((gx * rsn + gy * rc) >> 12, s) * mag) >> 8)) >> 2, (rp * mag) >> 10, i & 15, rot, 1, face, 256);
        }
      }
  }
  // the probe's own shadow, at the point opposite the Sun
  {
    const cr = cos16(CRAFT_YAW) >> 2, sr = sin16(CRAFT_YAW) >> 2;
    const pnx = st.pnx, pny = st.pny, pd = st.pd;
    const ax6 = st.ax >> 2, ay6 = st.ay >> 2;
    for (let i = 0; i < CRAFT.length; i += 4) {
      const ox = (CRAFT[i] * (s >> 4)) >> 10, oy = (CRAFT[i + 1] * (s >> 4)) >> 10; // Q6 LEDs
      const hx = (CRAFT[i + 2] * (s >> 4)) >> 10, hy = (CRAFT[i + 3] * (s >> 4)) >> 10;
      pnx[0] = cr;
      pny[0] = sr;
      pd[0] = (ox + hx) * 4096;
      pnx[1] = -cr;
      pny[1] = -sr;
      pd[1] = (hx - ox) * 4096;
      pnx[2] = -sr;
      pny[2] = cr;
      pd[2] = (oy + hy) * 4096;
      pnx[3] = sr;
      pny[3] = -cr;
      pd[3] = (hy - oy) * 4096;
      const mx = ax6 + ((ox * cr - oy * sr) >> 12), my = ay6 + ((ox * sr + oy * cr) >> 12);
      const ext = hx + hy + 64;
      poly(st, 4, ax6, ay6, (mx - ext) >> 6, (mx + ext) >> 6, (my - ext) >> 6, (my + ext) >> 6, 0, 0, 0, 256);
    }
    for (let i = 0; i < DISCS.length; i += 3) {
      const ox = (DISCS[i] * (s >> 4)) >> 10, oy = (DISCS[i + 1] * (s >> 4)) >> 10;
      disc(st, ax6 + ((ox * cr - oy * sr) >> 12), ay6 + ((ox * sr + oy * cr) >> 12), (DISCS[i + 2] * (s >> 4)) >> 10, 0, 0, 0, 256);
    }
  }

  // every LED its light by how far it is from the point opposite the Sun; the part that was not
  // drawn afresh is shown as it was
  const GN = st.GN, IX = st.IX;
  const ax2 = st.ax >> 7, ay2 = st.ay >> 7;
  for (let y = 0; y < H; y++) {
    let c = y * W;
    if (y < st.ya || y > st.yb) {
      for (let x = 0; x < W; x++, c++) {
        const p = IX[c] * 3;
        if ((LUT[p] | LUT[p + 1] | LUT[p + 2]) !== 0) display.setPixel(x, y, LUT[p], LUT[p + 1], LUT[p + 2]);
      }
      continue;
    }
    const ddy = 2 * y + 1 - ay2;
    let ddx = 1 - ax2;
    let d2 = ddx * ddx + ddy * ddy;
    for (let x = 0; x < W; x++, c++) {
      let i = d2 < 4096 ? d2 >> 3 : 512 + ((d2 - 4096) >> 8);
      if (i > 1023) i = 1023;
      const q = T[c] * 512 + ((V[c] * GN[i]) >> 8);
      IX[c] = q;
      const p = q * 3;
      if ((LUT[p] | LUT[p + 1] | LUT[p + 2]) !== 0) display.setPixel(x, y, LUT[p], LUT[p + 1], LUT[p + 2]);
      d2 += 4 * ddx + 4;
      ddx += 2;
    }
  }
}
