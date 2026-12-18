// ===== Patternflow pattern =====
// Title:   Suncatcher
// Family:  suncatcher
// Idea:    Cut crystals hang on threads in a sunny window and every facet bends the sun into its own small rainbow, so as each crystal twists one way on its thread and back the other, a flock of rainbows sweeps over the floor, walls and ceiling of a dim room, stretching where it reaches a corner and dimming together whenever a cloud covers the sun.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 593
// Round:   593
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Crystals=0..4, Twist=-1..1, Hour=-1..1
//
// Knob 1: Cut. How the crystals are cut. At -1 each is a ball of 48 small facets that throws small short rainbows all over the room. At the opening each is an octagonal drop of 16 facets in two rings, and its rainbows go round the room in a loose ring. At 1 each is a three-sided prism that throws a few long wide bands.
// Knob 2: Crystals. How many hang in the window: 1, 2, 3 at the opening, 4 or 6.
// Knob 3: Twist. How the threads turn. At -1 the crystals hang still and turn a little a minute, so the rainbows creep. At the opening each twists one way on its thread for a few seconds and back the other, and a draught from the window now and then sets it swinging. At 1 the threads are wound up and the crystals spin round several times before they unwind, so the rainbows race round the room.
// Knob 4: Hour. Where the sun is. At -1 it is high and white, the patch of sun lies short under the window and the rainbows fall on the floor near it. At 1 it is low and amber, the patch runs long across the floor and up the back wall, and the rainbows climb the back wall and the ceiling.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 240; // ticks run before the first frame
const NMAX = 6;
const NCRY = [1, 2, 3, 4, 6];
const NS = 48; // facet slots a crystal can have

// the room, in 1/1024 m, the eye at the origin looking down +z
const XL = -1434, XR = 1843, YF = -1485, YC = 1178, ZB = 4096, ZF = -1024;
// the window in the left wall: its glass, the cross of its bars and its frame
const WZ0 = 1536, WZ1 = 2970, WY0 = -563, WY1 = 973, WZM = 2253, WYM = 307, MUN = 36, FRM = 60;
// the eye: focal length in LEDs, the middle of the picture, turned 16 degrees to the left
const F = 58, CX = 32, CY = 60;
const YAW = 2913;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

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

const CYAW = cosQ(YAW), SYAW = sinQ(YAW);

// 1 / sqrt(1 - c * c) in Q12, by |c| in 1/256
const IS = new Int32Array(256);
for (let i = 0; i < 256; i++) IS[i] = ((1 << 26) / isqrt((65536 - i * i) << 12)) | 0;

// a rainbow along its length, red to violet, 64 steps
const SPK = [
  0, 120, 0, 0, 6, 255, 0, 0, 14, 255, 84, 0, 20, 255, 170, 0, 25, 240, 236, 0, 31, 70, 255, 24,
  37, 0, 236, 150, 42, 0, 170, 255, 49, 20, 50, 255, 56, 96, 0, 250, 63, 70, 0, 150,
];
const SPR = new Int32Array(64), SPG = new Int32Array(64), SPB = new Int32Array(64);
for (let k = 0; k + 4 < SPK.length; k += 4) {
  const a = SPK[k], b = SPK[k + 4];
  for (let s = a; s <= b; s++) {
    const f = (((s - a) << 8) / (b - a)) | 0;
    SPR[s] = SPK[k + 1] + (((SPK[k + 5] - SPK[k + 1]) * f) >> 8);
    SPG[s] = SPK[k + 2] + (((SPK[k + 6] - SPK[k + 2]) * f) >> 8);
    SPB[s] = SPK[k + 3] + (((SPK[k + 7] - SPK[k + 3]) * f) >> 8);
  }
}

// the facets' normals in Q14: a ball of 48, a drop of 16 in two rings, a prism of 3
const BALL = [
  3327, 16043, 0, -4204, 15360, 3851, 637, 14677, -7253, 5184, 13995, 6761, -9405, 13312, -1664, 8806, 12629, -5602,
  -2911, 11947, 10828, -5484, 11264, -10559, 11750, 10581, 4291, -12068, 9899, 4981, 5742, 9216, -12269, 4186, 8533, 13345,
  -12442, 7851, -7211, 14389, 7168, -3163, -8653, 6485, 12308, -1969, 5803, -15195, 11901, 5120, 10030, -15758, 4437, 652,
  11304, 3755, -11249, -743, 3072, 16076, -10385, 2389, -12445, 16149, 1707, 2173, -13423, 1024, 9339, 3595, 341, -15981,
  8144, -341, 14212, -15578, -1024, -4970, 14792, -1707, -6834, -6258, -2389, 14952, -5447, -3072, -15144, 14117, -3755, 7419,
  -15251, -4437, 4020, 8417, -5120, -13091, 2595, -5803, 15101, -11896, -6485, -9213, 14682, -7168, -1216, -9766, -7851, 10556,
  68, -8533, -13986, 9102, -9216, 10033, -13000, -9899, -1205, 9964, -10581, -7562, -2130, -11264, 11706, -5972, -11947, -9490,
  10066, -12629, 2759, -8498, -13312, 4361, 2962, -13995, -7988, 2745, -14677, 6744, -5152, -15360, -2442, 3179, -16043, -980,
];
// The drop is cut by hand: its two rings of eight are not quite even, so it
// throws the same rainbows only once a turn.
const PEND = [
  13583, 9162, 0, 11114, 7182, 9661, -1573, 10087, 12815, -8822, 7943, 11292, -14947, 6664, -783, -10004, 9630, -8696,
  -490, 8438, -14035, 9187, 7438, -11345, 13884, -7438, 4511, 4533, -9630, 12456, -5607, -6664, 13878, -13021, -8438, 5261,
  -12053, -10087, -4627, -5802, -6924, -13669, 4474, -8923, -12992, 12768, -7943, -6506,
];
const PRISM = [16026, 0, 3406, -12365, 0, 10749, -6402, 0, -15082];
// how much light a facet takes, of 256, for each cut; the drop's facets are of different sizes
const WB = 120, WR = 520;
const WP = [300, 220, 280, 200, 320, 240, 260, 230, 250, 310, 210, 270, 230, 290, 260, 240];

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

function newState() {
  return {
    init: 0, rs: 1, acc: 0,
    cv: 0, ni: 2, tv: 0, hv: 15, n: 3,
    // each crystal: where it hangs, its turn and swing
    PX: new Int32Array(NMAX), PY: new Int32Array(NMAX), PZ: new Int32Array(NMAX),
    VX: new Int32Array(NMAX), VY: new Int32Array(NMAX), VZ: new Int32Array(NMAX),
    JZ: new Int32Array(NMAX), JL: new Int32Array(NMAX),
    TH: new Int32Array(NMAX), T0: new Int32Array(NMAX), OM: new Int32Array(NMAX),
    WV: new Int32Array(NMAX), WT: new Int32Array(NMAX), WC: new Int32Array(NMAX),
    BX: new Int32Array(NMAX), BZ: new Int32Array(NMAX), VBX: new Int32Array(NMAX), VBZ: new Int32Array(NMAX),
    gust: 300,
    // the sun's wander and the clouds
    P1: 0, P2: 0, P3: 0, P4: 0,
    cl: 256, ct: 256, ctm: 0, cloudy: 0,
    // the facets at the present cut
    ccv: 9999, NX: new Int32Array(NS), NY: new Int32Array(NS), NZ: new Int32Array(NS), NW: new Int32Array(NS),
    // the room: each LED's colour and how much sky reaches it
    ALB: null, BASE: null, GLS: null,
    TC: new Int32Array(W), PC: new Int32Array(W), TR: new Int32Array(H), PR: new Int32Array(H),
    DX: new Int32Array(W), DZ: new Int32Array(W), DY: new Int32Array(H),
    FB: new Uint8Array(W * H * 3),
  };
}

// where each crystal hangs in the window
function layout(s) {
  const n = s.n;
  for (let i = 0; i < n; i++) {
    const z = WZ0 + 200 + (((WZ1 - WZ0 - 400) * (2 * i + 1)) / (2 * n) | 0) + s.JZ[i];
    const y = WY1 - 160 - s.JL[i];
    const x = XL + 95;
    s.PX[i] = x;
    s.PY[i] = y;
    s.PZ[i] = z;
    // the way to the eye, in Q14
    const l = isqrt(x * x + y * y + z * z);
    s.VX[i] = ((-x << 14) / l) | 0;
    s.VY[i] = ((-y << 14) / l) | 0;
    s.VZ[i] = ((-z << 14) / l) | 0;
  }
}

// ---- the room, built once ----
function buildRoom(s) {
  for (let x = 0; x < W; x++) {
    const dcx = (((2 * x + 1 - 2 * CX) << 11) / F) | 0;
    const dx = ((dcx * CYAW) >> 14) - (SYAW >> 2);
    const dz = ((dcx * SYAW) >> 14) + (CYAW >> 2);
    s.DX[x] = dx;
    s.DZ[x] = dz;
    let t = ((ZB << 12) / dz) | 0, p = 4;
    if (dx < 0) {
      const u = ((XL << 12) / dx) | 0;
      if (u < t) { t = u; p = 2; }
    } else if (dx > 0) {
      const u = ((XR << 12) / dx) | 0;
      if (u < t) { t = u; p = 3; }
    }
    s.TC[x] = t;
    s.PC[x] = p;
  }
  for (let y = 0; y < H; y++) {
    const dy = (((2 * CY - 2 * y - 1) << 11) / F) | 0;
    s.DY[y] = dy;
    if (dy < 0) { s.TR[y] = ((YF << 12) / dy) | 0; s.PR[y] = 0; }
    else { s.TR[y] = ((YC << 12) / dy) | 0; s.PR[y] = 1; }
  }
  const ALB = new Uint8Array(W * H * 3), BASE = new Uint8Array(W * H * 3), GLS = new Uint8Array(W * H);
  const wx = XL, wy = (WY0 + WY1) >> 1, wz = (WZ0 + WZ1) >> 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const tc = s.TC[x], tr = s.TR[y];
      const t = tc <= tr ? tc : tr, p = tc <= tr ? s.PC[x] : s.PR[y];
      const px = (t * s.DX[x]) >> 12, py = (t * s.DY[y]) >> 12, pz = (t * s.DZ[x]) >> 12;
      let r = 214, g = 200, b = 182; // plaster
      if (p === 0) {
        // oak boards running away from the eye
        const u = px - XL;
        const bi = (u / 135) | 0;
        const h = Math.imul(bi + 7, 0x9e3779b1) >>> 24;
        const sh = 196 + (h & 63) - 32;
        r = (sh * 232) >> 8;
        g = (sh * 150) >> 8;
        b = (sh * 84) >> 8;
        if (bi & 1) {
          r = (r * 224) >> 8;
          g = (g * 220) >> 8;
          b = (b * 216) >> 8;
        }
      } else if (p === 1) {
        r = 190; g = 186; b = 180;
      } else if (py < YF + 92) {
        // the skirting board
        r = 236; g = 232; b = 224;
        if (py > YF + 80) { r = 170; g = 166; b = 160; }
      }
      if (p === 2) {
        // the window's white frame round the glass
        if (pz > WZ0 - FRM && pz < WZ1 + FRM && py > WY0 - FRM && py < WY1 + FRM) { r = 240; g = 238; b = 232; }
      }
      const i = y * W + x;
      ALB[i * 3] = r;
      ALB[i * 3 + 1] = g;
      ALB[i * 3 + 2] = b;
      // sky through the window, by how the surface faces it and how far it is
      const vx = wx - px, vy = wy - py, vz = wz - pz;
      const l2 = vx * vx + vy * vy + vz * vz;
      const l = isqrt(l2) + 1;
      let fn = p === 0 ? vy : p === 1 ? -vy : p === 2 ? 0 : p === 3 ? -vx : -vz;
      if (fn < 0) fn = 0;
      const fw = -vx > 0 ? -vx : 0;
      const ff = ((((fn << 10) / l) | 0) * (((fw << 10) / l) | 0)) >> 10; // Q10
      const d2 = l2 >> 10;
      let a = 34 + (((ff * 110) / (380 + (d2 >> 1))) | 0);
      // corners and the angle of the floor and walls take a little less
      let e = 4096;
      if (p !== 0) e = Math.min(e, py - YF);
      if (p !== 1) e = Math.min(e, YC - py);
      if (p !== 2) e = Math.min(e, px - XL);
      if (p !== 3) e = Math.min(e, XR - px);
      if (p !== 4) e = Math.min(e, ZB - pz);
      if (e < 400) a = (a * (160 + ((e * 96) / 400 | 0))) >> 8;
      if (p === 2) a += 16;
      if (a > 255) a = 255;
      if (a < 0) a = 0;
      BASE[i * 3] = (r * a) >> 8;
      BASE[i * 3 + 1] = (g * a) >> 8;
      BASE[i * 3 + 2] = (b * a) >> 8;
      if (p === 2 && pz > WZ0 && pz < WZ1 && py > WY0 && py < WY1) {
        // the glass: sky, paler low down, and the cross of the bars, softened
        // over the width an LED covers on the slanting wall
        const k = ((py - WY0) << 8) / (WY1 - WY0) | 0;
        let gr = 230 - ((k * 90) >> 8), gg = 236 - ((k * 50) >> 8), gb = 246;
        let mz = pz - WZM, my = py - WYM;
        if (mz < 0) mz = -mz;
        if (my < 0) my = -my;
        let m = mz < my ? mz : my;
        m -= MUN - 40;
        if (m < 80) {
          const k2 = m <= 0 ? 186 : 186 - ((m * 186) / 80 | 0);
          gr = (gr * (256 - k2)) >> 8;
          gg = (gg * (256 - k2)) >> 8;
          gb = (gb * (250 - k2)) >> 8;
        }
        BASE[i * 3] = gr;
        BASE[i * 3 + 1] = gg;
        BASE[i * 3 + 2] = gb;
        GLS[i] = 1;
      }
    }
  }
  s.ALB = ALB;
  s.BASE = BASE;
  s.GLS = GLS;
}

// the facets at cut cv, -256..256
function facets(s) {
  const cv = s.cv;
  for (let k = 0; k < NS; k++) {
    let x, y, z, w;
    if (cv <= 0) {
      const a = cv + 256;
      const bx = BALL[k * 3], by = BALL[k * 3 + 1], bz = BALL[k * 3 + 2];
      if (k < 16) {
        x = bx + (((PEND[k * 3] - bx) * a) >> 8);
        y = by + (((PEND[k * 3 + 1] - by) * a) >> 8);
        z = bz + (((PEND[k * 3 + 2] - bz) * a) >> 8);
        w = WB + (((WP[k] - WB) * a) >> 8);
      } else {
        x = bx; y = by; z = bz;
        w = (WB * (256 - a)) >> 8;
      }
    } else if (k < 16) {
      const a = cv, m = k % 3;
      x = PEND[k * 3] + (((PRISM[m * 3] - PEND[k * 3]) * a) >> 8);
      y = PEND[k * 3 + 1] + (((PRISM[m * 3 + 1] - PEND[k * 3 + 1]) * a) >> 8);
      z = PEND[k * 3 + 2] + (((PRISM[m * 3 + 2] - PEND[k * 3 + 2]) * a) >> 8);
      w = k < 3 ? WP[k] + (((WR - WP[k]) * a) >> 8) : (WP[k] * (256 - a)) >> 8;
    } else {
      x = 0; y = 16384; z = 0; w = 0;
    }
    const l = isqrt(x * x + y * y + z * z) || 1;
    s.NX[k] = ((x << 14) / l) | 0;
    s.NY[k] = ((y << 14) / l) | 0;
    s.NZ[k] = ((z << 14) / l) | 0;
    s.NW[k] = w;
  }
  s.ccv = cv;
}

// the sun's way into the room, Q14, and its colour
function sun(s, out) {
  const hv = s.hv;
  const el = at3([8374, 6006, 2913], hv) + ((sinQ(s.P1 >> 8) * 455 + sinQ(s.P2 >> 8) * 273) >> 14);
  const az = at3([3277, 5825, 8738], hv) + ((sinQ(s.P3 >> 8) * 728 + sinQ(s.P4 >> 8) * 364) >> 14);
  const ce = cosQ(el);
  out.x = (ce * cosQ(az)) >> 14;
  out.y = -sinQ(el);
  out.z = (ce * sinQ(az)) >> 14;
  out.r = 255;
  out.g = at3([238, 214, 172], hv);
  out.b = at3([210, 160, 92], hv);
}

function tick(s) {
  const tv = s.tv;
  const K = at3([141, 272, 460], tv);
  const D = at3([364, 55, 27], tv);
  const gA = at3([3000, 26000, 60000], tv);
  const sA = at3([4000, 22000, 36000], tv);
  const wM = at3([6, 40, 640], tv);
  // a draught from the window
  if (--s.gust <= 0) {
    s.gust = at3([900, 240, 120], tv) + rndi(s, at3([1800, 480, 240], tv));
    for (let i = 0; i < NMAX; i++) {
      s.OM[i] += ((rndi(s, 513) - 256) * gA) >> 8;
      s.VBX[i] += ((rndi(s, 513) - 256) * sA) >> 8;
      s.VBZ[i] += ((rndi(s, 513) - 256) * sA) >> 8;
    }
  }
  for (let i = 0; i < NMAX; i++) {
    // where the thread would rest wanders as it winds and unwinds
    if (--s.WC[i] <= 0) {
      s.WC[i] = 240 + rndi(s, 900);
      s.WT[i] = rndi(s, 2 * wM + 1) - wM;
      if (tv < -128) s.WT[i] = (s.WT[i] >> 2) + wM;
    }
    s.WV[i] += (s.WT[i] - s.WV[i]) >> 6;
    s.T0[i] += s.WV[i];
    const dth = s.TH[i] - s.T0[i];
    s.OM[i] += -((dth * K) >> 12) - ((s.OM[i] * D) >> 16);
    s.TH[i] += s.OM[i] >> 8;
    if (s.TH[i] > 1 << 24 || s.TH[i] < -(1 << 24)) {
      const sh = s.TH[i] & ~65535;
      s.TH[i] -= sh;
      s.T0[i] -= sh;
    }
    // a small swing on the thread
    s.VBX[i] += -((s.BX[i] * 7361) >> 12) - ((s.VBX[i] * 136) >> 16);
    s.VBZ[i] += -((s.BZ[i] * 7361) >> 12) - ((s.VBZ[i] * 136) >> 16);
    s.BX[i] += s.VBX[i] >> 8;
    s.BZ[i] += s.VBZ[i] >> 8;
  }
  // the sun wanders a little
  s.P1 = (s.P1 + 2883) & 0xffffff;
  s.P2 = (s.P2 + 1852) & 0xffffff;
  s.P3 = (s.P3 + 3830) & 0xffffff;
  s.P4 = (s.P4 + 1325) & 0xffffff;
  // clouds
  if (--s.ctm <= 0) {
    if (s.cloudy) {
      s.cloudy = 0;
      s.ct = 256;
      s.ctm = 1500 + rndi(s, 2400);
    } else {
      s.cloudy = 1;
      s.ct = 120 + rndi(s, 70);
      s.ctm = 180 + rndi(s, 300);
    }
  }
  if (s.cloudy && (s.ctm & 31) === 0) {
    let c = s.ct + rndi(s, 41) - 20;
    s.ct = c < 100 ? 100 : c > 200 ? 200 : c;
  }
  if (s.cl < s.ct) s.cl += s.ct - s.cl > 3 ? 3 : s.ct - s.cl;
  else if (s.cl > s.ct) s.cl -= s.cl - s.ct > 3 ? 3 : s.cl - s.ct;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.cv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.tv = cl(kv[2], -256, 256);
  s.hv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    buildRoom(s);
    for (let i = 0; i < NMAX; i++) {
      s.JZ[i] = rndi(s, 121) - 60;
      s.JL[i] = rndi(s, 700);
      s.TH[i] = rndi(s, 65536);
      s.T0[i] = s.TH[i] + rndi(s, 16385) - 8192;
      s.OM[i] = rndi(s, 20001) - 10000;
      s.WC[i] = rndi(s, 600);
      s.BX[i] = rndi(s, 401) - 200;
      s.BZ[i] = rndi(s, 401) - 200;
    }
    s.P1 = rndi(s, 65536) << 8;
    s.P2 = rndi(s, 65536) << 8;
    s.P3 = rndi(s, 65536) << 8;
    s.P4 = rndi(s, 65536) << 8;
    s.ctm = 1800 + rndi(s, 2400);
    s.ni = ni;
    s.n = NCRY[ni];
    layout(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    s.ni = ni;
    s.n = NCRY[ni];
    layout(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----
const SUN = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 };
const HIT = { x: 0, y: 0, z: 0, p: 0, t: 0 };
const PRJ = { x: 0, y: 0, z: 0 };

// a ray from (cx, cy, cz) along a Q14 direction to the first wall; false if it is lost
function hit(cx, cy, cz, dx, dy, dz) {
  let t = 1 << 30, p = -1;
  if (dy < 0) {
    const u = (((YF - cy) << 14) / dy) | 0;
    if (u < t) { t = u; p = 0; }
  } else if (dy > 0) {
    const u = (((YC - cy) << 14) / dy) | 0;
    if (u < t) { t = u; p = 1; }
  }
  if (dx < 0) {
    const u = (((XL - cx) << 14) / dx) | 0;
    if (u < t) { t = u; p = 2; }
  } else if (dx > 0) {
    const u = (((XR - cx) << 14) / dx) | 0;
    if (u < t) { t = u; p = 3; }
  }
  if (dz > 0) {
    const u = (((ZB - cz) << 14) / dz) | 0;
    if (u < t) { t = u; p = 4; }
  } else if (dz < 0) {
    const u = (((ZF - cz) << 14) / dz) | 0;
    if (u < t) { t = u; p = 5; }
  }
  if (p < 0 || p === 5) return false;
  HIT.x = cx + ((dx * t) >> 14);
  HIT.y = cy + ((dy * t) >> 14);
  HIT.z = cz + ((dz * t) >> 14);
  HIT.p = p;
  HIT.t = t;
  // out through the glass
  if (p === 2 && HIT.z > WZ0 && HIT.z < WZ1 && HIT.y > WY0 && HIT.y < WY1) return false;
  return true;
}

// a world point to the picture, in 1/16 LED
function proj(px, py, pz) {
  const xc = (px * CYAW + pz * SYAW) >> 14;
  const zc = (pz * CYAW - px * SYAW) >> 14;
  if (zc < 256) return false;
  PRJ.x = CX * 16 + (((F * 16 * xc) / zc) | 0);
  PRJ.y = CY * 16 - (((F * 16 * py) / zc) | 0);
  PRJ.z = zc;
  return true;
}

// a stretch of rainbow from a to b, spectrum s0..s1, half width hw, all in 1/16 LED
function band(FB, ax, ay, bx, by, s0, s1, hw, I, capA, capB, tr, tg, tb, Lm) {
  const ddx = bx - ax, ddy = by - ay;
  if (ddx > 4000 || ddx < -4000 || ddy > 4000 || ddy < -4000) return;
  let L = isqrt(ddx * ddx + ddy * ddy);
  let ux = 4096, uy = 0;
  if (L >= 4) {
    ux = ((ddx << 12) / L) | 0;
    uy = ((ddy << 12) / L) | 0;
  } else L = 4;
  if (L > Lm) return;
  const x0 = ((ax < bx ? ax : bx) - hw - 16) >> 4, x1 = ((ax > bx ? ax : bx) + hw + 16) >> 4;
  const y0 = ((ay < by ? ay : by) - hw - 16) >> 4, y1 = ((ay > by ? ay : by) + hw + 16) >> 4;
  if (x1 < 0 || y1 < 0 || x0 >= W || y0 >= H) return;
  const IH = ((256 << 12) / hw) | 0, IH2 = ((256 << 12) / (hw * hw)) | 0, IL = ((1 << 16) / L) | 0;
  const xa = x0 < 0 ? 0 : x0, xb = x1 >= W ? W - 1 : x1;
  const ya = y0 < 0 ? 0 : y0, yb = y1 >= H ? H - 1 : y1;
  for (let y = ya; y <= yb; y++) {
    const qy = (y << 4) + 8 - ay;
    for (let x = xa; x <= xb; x++) {
      const qx = (x << 4) + 8 - ax;
      let pp = (qx * uy - qy * ux) >> 12;
      if (pp < 0) pp = -pp;
      if (pp >= hw) continue;
      const al = (qx * ux + qy * uy) >> 12;
      let fade = 256, sp;
      if (al < 0) {
        if (!capA || al <= -hw) continue;
        fade = 256 + ((al * IH) >> 12);
        sp = s0;
      } else if (al > L) {
        if (!capB || al - L >= hw) continue;
        fade = 256 - (((al - L) * IH) >> 12);
        sp = s1;
      } else sp = s0 + (((((al * IL) >> 8) * (s1 - s0)) >> 8));
      const prof = 256 - ((pp * pp * IH2) >> 12);
      const v = (((I * prof) >> 8) * fade) >> 8;
      const i = (y * W + x) * 3;
      let r = FB[i] + ((((SPR[sp] * v) >> 8) * tr) >> 8);
      let g = FB[i + 1] + ((((SPG[sp] * v) >> 8) * tg) >> 8);
      let b = FB[i + 2] + ((((SPB[sp] * v) >> 8) * tb) >> 8);
      FB[i] = r > 255 ? 255 : r;
      FB[i + 1] = g > 255 ? 255 : g;
      FB[i + 2] = b > 255 ? 255 : b;
    }
  }
}

// three points of one rainbow on the walls, red, middle, violet
const RB = new Int32Array(12);
const PL = new Int32Array(3);
// the crystal on the picture, LED by LED from where its middle hangs
const DROP = [0, -1, -1, 0, 0, 0, 1, 0, -1, 1, 0, 1, 1, 1, 0, 2];

// Where on the picture the patch of sun can fall on the floor, the right wall
// and the back wall: the window's corners carried along the sun's line to
// each, and a box round them. Only the LEDs in a box are tried for sun.
const PB = new Int32Array(12);
function patchBox(Sx, Sy, Sz) {
  for (let w = 0; w < 3; w++) {
    let x0 = 9999, x1 = -9999, y0 = 9999, y1 = -9999, all = 0;
    const d = w === 0 ? -Sy : w === 1 ? Sx : Sz;
    if (d > 0) {
      for (let c = 0; c < 4; c++) {
        const cy = c & 1 ? WY1 + 32 : WY0 - 32, cz = c & 2 ? WZ1 + 32 : WZ0 - 32;
        let px, py, pz;
        if (w === 0) {
          const u = YF - cy;
          px = XL + ((u * Sx) / Sy | 0);
          py = YF;
          pz = cz + ((u * Sz) / Sy | 0);
        } else if (w === 1) {
          const u = XR - XL;
          px = XR;
          py = cy + ((u * Sy) / Sx | 0);
          pz = cz + ((u * Sz) / Sx | 0);
        } else {
          const u = ZB - cz;
          px = XL + ((u * Sx) / Sz | 0);
          py = cy + ((u * Sy) / Sz | 0);
          pz = ZB;
        }
        if (px > 16000 || px < -16000 || py > 16000 || py < -16000 || pz > 16000 || !proj(px, py, pz)) {
          all = 1;
          break;
        }
        const qx = PRJ.x >> 4, qy = PRJ.y >> 4;
        if (qx < x0) x0 = qx;
        if (qx > x1) x1 = qx;
        if (qy < y0) y0 = qy;
        if (qy > y1) y1 = qy;
      }
      if (all) { x0 = 0; x1 = W - 1; y0 = 0; y1 = H - 1; }
      else { x0--; x1++; y0--; y1++; }
    }
    PB[w * 4] = x0;
    PB[w * 4 + 1] = x1;
    PB[w * 4 + 2] = y0;
    PB[w * 4 + 3] = y1;
  }
}

export function draw(display, params) {
  const s = params.st;
  const FB = s.FB, ALB = s.ALB, BASE = s.BASE, GLS = s.GLS;
  sun(s, SUN);
  const Sx = SUN.x, Sy = SUN.y, Sz = SUN.z;
  const KY = ((-Sy << 12) / Sx) | 0, KZ = ((Sz << 12) / Sx) | 0;
  const cl = s.cl;
  // the room in the light from the sky, and the sky in the glass
  const bounce = 256 + ((cl * 80) >> 8);
  const sky = 120 + ((cl * 120) >> 8);
  for (let i = 0; i < W * H; i++) {
    const f = GLS[i] ? sky : bounce;
    const r = (BASE[i * 3] * f) >> 8, g = (BASE[i * 3 + 1] * f) >> 8, b = (BASE[i * 3 + 2] * f) >> 8;
    FB[i * 3] = r > 255 ? 255 : r;
    FB[i * 3 + 1] = g > 255 ? 255 : g;
    FB[i * 3 + 2] = b > 255 ? 255 : b;
  }
  // the patch of sun on the floor, the right wall and the back wall, by how
  // square the sun meets each, with the cross of the bars in it
  const sr = (SUN.r * cl) >> 8, sg = (SUN.g * cl) >> 8, sb = (SUN.b * cl) >> 8;
  patchBox(Sx, Sy, Sz);
  for (let w = 0; w < 3; w++) {
    const pw = w === 0 ? 0 : w === 1 ? 3 : 4;
    const inc = w === 0 ? -Sy : w === 1 ? Sx : Sz;
    if (inc <= 0) continue;
    const xa = PB[w * 4] < 0 ? 0 : PB[w * 4], xb = PB[w * 4 + 1] >= W ? W - 1 : PB[w * 4 + 1];
    const ya = PB[w * 4 + 2] < 0 ? 0 : PB[w * 4 + 2], yb = PB[w * 4 + 3] >= H ? H - 1 : PB[w * 4 + 3];
    for (let y = ya; y <= yb; y++) {
      const tr = s.TR[y], pr = s.PR[y], dy = s.DY[y];
      for (let x = xa; x <= xb; x++) {
        const tc = s.TC[x];
        const t = tc <= tr ? tc : tr, p = tc <= tr ? s.PC[x] : pr;
        if (p !== pw) continue;
        const px = (t * s.DX[x]) >> 12, py = (t * dy) >> 12, pz = (t * s.DZ[x]) >> 12;
        const dxp = px - XL;
        const wy = py + ((KY * dxp) >> 12), wz = pz - ((KZ * dxp) >> 12);
        let e = wz - WZ0;
        if (WZ1 - wz < e) e = WZ1 - wz;
        if (wy - WY0 < e) e = wy - WY0;
        if (WY1 - wy < e) e = WY1 - wy;
        let mz = wz - WZM, my = wy - WYM;
        if (mz < 0) mz = -mz;
        if (my < 0) my = -my;
        const m = (mz < my ? mz : my) - MUN;
        if (m < e) e = m;
        e += 16;
        if (e <= 0) continue;
        const lit = e >= 32 ? 256 : e << 3;
        const k = (((lit * inc) >> 14) * 400) >> 8;
        const i = (y * W + x) * 3;
        const r = FB[i] + ((ALB[i] * ((k * sr) >> 8)) >> 8);
        const g = FB[i + 1] + ((ALB[i + 1] * ((k * sg) >> 8)) >> 8);
        const b = FB[i + 2] + ((ALB[i + 2] * ((k * sb) >> 8)) >> 8);
        FB[i] = r > 255 ? 255 : r;
        FB[i + 1] = g > 255 ? 255 : g;
        FB[i + 2] = b > 255 ? 255 : b;
      }
    }
  }

  // the rainbows
  if (s.ccv !== s.cv) facets(s);
  const cv = s.cv;
  const disp = at3([1092, 1911, 5461], cv);
  const wide = at3([256, 256, 512], cv);
  const n = s.n;
  const GL = [0, 0, 0, 0, 0, 0];
  const GS = [0, 0, 0, 0, 0, 0];
  for (let c = 0; c < n; c++) {
    const cx = s.PX[c], cy = s.PY[c], cz = s.PZ[c];
    // the crystal's turn on its thread and its swing, as a matrix in Q14
    const ct = cosQ(s.TH[c]), st = sinQ(s.TH[c]);
    const ca = cosQ(s.BX[c]), sa = sinQ(s.BX[c]);
    const cb = cosQ(s.BZ[c]), sbz = sinQ(s.BZ[c]);
    // Rx(a) * Rz(b)
    const a00 = cb, a01 = -sbz, a02 = 0;
    const a10 = (ca * sbz) >> 14, a11 = (ca * cb) >> 14, a12 = -sa;
    const a20 = (sa * sbz) >> 14, a21 = (sa * cb) >> 14, a22 = ca;
    // Ry(th) * that
    const m00 = (ct * a00 + st * a20) >> 14, m01 = (ct * a01 + st * a21) >> 14, m02 = (ct * a02 + st * a22) >> 14;
    const m10 = a10, m11 = a11, m12 = a12;
    const m20 = (-st * a00 + ct * a20) >> 14, m21 = (-st * a01 + ct * a21) >> 14, m22 = (-st * a02 + ct * a22) >> 14;
    const vx = s.VX[c], vy = s.VY[c], vz = s.VZ[c];
    for (let k = 0; k < NS; k++) {
      const w = s.NW[k];
      if (w <= 0) continue;
      const n0x = s.NX[k], n0y = s.NY[k], n0z = s.NZ[k];
      const nx = (m00 * n0x + m01 * n0y + m02 * n0z) >> 14;
      const ny = (m10 * n0x + m11 * n0y + m12 * n0z) >> 14;
      const nz = (m20 * n0x + m21 * n0y + m22 * n0z) >> 14;
      const cs = (nx * Sx + ny * Sy + nz * Sz) >> 14;
      let ex, ey, ez, sx, sy2, sz, I;
      const ac = cs < 0 ? -cs : cs;
      if (ac < 1966) continue;
      const is = IS[(ac > 16320 ? 16320 : ac) >> 6];
      if (cs > 0) {
        // through the crystal and out of this facet, bent away from the sun's line
        sx = Sx; sy2 = Sy; sz = Sz;
        ex = ((nx - ((cs * Sx) >> 14)) * is) >> 12;
        ey = ((ny - ((cs * Sy) >> 14)) * is) >> 12;
        ez = ((nz - ((cs * Sz) >> 14)) * is) >> 12;
        I = (w * (cs > 8192 ? 256 : (cs - 1966) * 256 / 6226 | 0)) >> 8;
      } else {
        // back off this facet toward the window wall
        sx = Sx - ((2 * cs * nx) >> 14);
        sy2 = Sy - ((2 * cs * ny) >> 14);
        sz = Sz - ((2 * cs * nz) >> 14);
        ex = ((nx + ((cs * sx) >> 14)) * is) >> 12;
        ey = ((ny + ((cs * sy2) >> 14)) * is) >> 12;
        ez = ((nz + ((cs * sz) >> 14)) * is) >> 12;
        I = (w * 200) >> 8;
      }
      const d0 = cs > 0 ? 2913 + ((6918 * (16384 - cs)) >> 14) : 546;
      let ok = 0;
      for (let q = 0; q < 3; q++) {
        const dd = d0 + ((disp * q) >> 1);
        const co = cosQ(dd), si = sinQ(dd);
        const dx = (sx * co + ex * si) >> 14, dy = (sy2 * co + ey * si) >> 14, dz = (sz * co + ez * si) >> 14;
        // a sparkle when this colour comes straight to the eye
        const dv = (dx * vx + dy * vy + dz * vz) >> 14;
        if (dv > 16300) {
          const gl = ((dv - 16300) * w) >> 6;
          if (gl > GL[c]) { GL[c] = gl; GS[c] = q * 31 + 1; }
        }
        if (!hit(cx, cy, cz, dx, dy, dz)) break;
        if (!proj(HIT.x, HIT.y, HIT.z)) break;
        RB[q * 4] = PRJ.x;
        RB[q * 4 + 1] = PRJ.y;
        // brightness: falls off with distance, and with how slant it lands
        const pl = HIT.p;
        let inc = pl < 2 ? dy : pl < 4 ? dx : dz;
        if (inc < 0) inc = -inc;
        const dm = HIT.t >> 6;
        RB[q * 4 + 2] = (((I * inc) >> 14) * 280) / (64 + dm) | 0;
        // its width grows with the distance
        let hw = ((F * 8 * (56 + (HIT.t >> 4))) / PRJ.z) | 0;
        hw = (hw * wide) >> 8;
        RB[q * 4 + 3] = hw < 26 ? 26 : hw > 64 ? 64 : hw;
        PL[q] = HIT.p;
        ok++;
      }
      if (ok < 3) continue;
      const cl2 = cl;
      const tr = (SUN.r * cl2) >> 8, tg = (SUN.g * cl2) >> 8, tb = (SUN.b * cl2) >> 8;
      // a band on one wall may run long; one that crosses a corner is kept short
      band(FB, RB[0], RB[1], RB[4], RB[5], 0, 31, (RB[3] + RB[7]) >> 1, (RB[2] + RB[6]) >> 1, 1, 0, tr, tg, tb, PL[0] === PL[1] ? 640 : 320);
      band(FB, RB[4], RB[5], RB[8], RB[9], 32, 63, (RB[7] + RB[11]) >> 1, (RB[6] + RB[10]) >> 1, 0, 1, tr, tg, tb, PL[1] === PL[2] ? 640 : 320);
    }
  }

  // the threads and the crystals against the sky
  for (let c = 0; c < n; c++) {
    if (!proj(s.PX[c], WY1, s.PZ[c])) continue;
    const tx = PRJ.x, ty = PRJ.y;
    if (!proj(s.PX[c], s.PY[c], s.PZ[c])) continue;
    const gx = PRJ.x, gy = PRJ.y;
    const yA = ty >> 4, yB = gy >> 4;
    for (let y = yA; y < yB; y++) {
      if (y < 0 || y >= H) continue;
      const x = (tx + (((gx - tx) * (y - yA)) / (yB - yA || 1) | 0)) >> 4;
      if (x < 0 || x >= W) continue;
      const i = (y * W + x) * 3;
      FB[i] = (FB[i] * 120) >> 8;
      FB[i + 1] = (FB[i + 1] * 120) >> 8;
      FB[i + 2] = (FB[i + 2] * 120) >> 8;
    }
    const lx = gx >> 4, ly = gy >> 4;
    let gl = GL[c];
    if (gl > 400) gl = 400;
    const sp = GS[c] ? GS[c] - 1 : -1;
    // the crystal: a drop of eight LEDs against the sky, the sky bent through it and in each LED a
    // facet whose colour turns with the crystal, and now and then a facet catching the sun white
    for (let k = 0; k < 8; k++) {
      const x = lx + DROP[k * 2], y = ly + DROP[k * 2 + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const i = (y * W + x) * 3;
      const f = ((s.TH[c] >> 9) + k * 23) & 63;
      const lv = k === 2 || k === 5 ? 150 : 110;
      let fl = cosQ(s.TH[c] * 2 + k * 11000) - 9000;
      fl = fl > 0 ? (fl * cl) >> 13 : 0;
      if (k === 2 || k === 5) fl += 40;
      const r = ((FB[i] * 110) >> 8) + ((SPR[f] * lv) >> 8) + fl;
      const g = ((FB[i + 1] * 110) >> 8) + ((SPG[f] * lv) >> 8) + fl;
      const b = ((FB[i + 2] * 110) >> 8) + ((SPB[f] * lv) >> 8) + fl;
      FB[i] = r > 255 ? 255 : r;
      FB[i + 1] = g > 255 ? 255 : g;
      FB[i + 2] = b > 255 ? 255 : b;
    }
    // a glint when a facet sends the sun straight to the eye: a star whose arms grow with it
    if (gl > 16) {
      const ar = gl > 200 ? 3 : gl > 80 ? 2 : 1;
      for (let k = -ar; k <= ar; k++) {
        for (let h = 0; h < 2; h++) {
          const x = lx + (h ? k : 0), y = ly + (h ? 0 : k);
          if (h === 0 && k === 0) continue;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const i = (y * W + x) * 3;
          const d = k < 0 ? -k : k;
          const v = d === 0 ? gl : (gl * (d === 1 ? 150 : d === 2 ? 70 : 30)) >> 8;
          let r = FB[i], g = FB[i + 1], b = FB[i + 2];
          if (sp >= 0) {
            r += (SPR[sp] * v) >> 8;
            g += (SPG[sp] * v) >> 8;
            b += (SPB[sp] * v) >> 8;
          } else {
            r += v;
            g += v;
            b += v;
          }
          FB[i] = r > 255 ? 255 : r;
          FB[i + 1] = g > 255 ? 255 : g;
          FB[i + 2] = b > 255 ? 255 : b;
        }
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
