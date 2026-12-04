// ===== Patternflow pattern =====
// Title:   Scissor Ring
// Family:  hoberman
// Idea:    A Hoberman ring of angulated scissor links, every link a rigid bend of two equal arms pinned to its partner at the bend and to the next unit at its ends, opens from a thick star-shaped knot into a thin lace of rhombi and closes again on one unfolding angle that keeps every pin exactly where its neighbours need it, with one to four rings of different sizes standing in a column, each at its own phase and turning slowly, so the same structure shows its two faces on one panel.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Hoberman circle, the expanding ring of angulated scissor links (Chuck Hoberman, around 1990, year from memory); the solution as a ring of triangles through the centre, its winding into star polygons and the drawing original, pattern round 346
// Round:   346
// ===============================
// @matrix 64x128
// @knobs Units=6..16, Kink=0.5..3, Tiers=1..4, Reach=0..1
//
// Knob 1: Units. How many scissor units close one ring, 6 at the opening up to 16. Few units make a coarse star or a hexagon, many make a fine lace of small rhombi. The bend of the links follows it, because a ring of N units can only close if its links turn by a whole number of 360/N degrees.
// Knob 2: Kink. How far each link bends away from straight, in radians, from 0.5 to 3. A link can only bend by a whole number m of the ring's 360/N degree steps, so the knob snaps to the nearest one: 0.5 asks for a nearly straight link and gets one step, the plain Hoberman ring, a chain of rhombi, and 2, the opening, bends the links of 6 units by 120 degrees. With m above 1 every unit reaches over m neighbours and the ring closes as a star polygon, and when m and N share a factor it falls into several rings woven through one another (6 units at m = 2 are two triangles, 12 units at m = 4 are four). A bigger bend changes the ring's shape more and its size less: its pivots close to a quarter of their radius at 16 units and m = 1, and to nine tenths at 6 units and m = 2.
// Knob 3: Tiers. How many rings stand in the column, 1 at the opening (one big ring) up to 4. Two to four rings share the 128 rows at different sizes, each folded to its own phase and turning its own way, so a tight knot and an open lace stand together.
// Knob 4: Reach. How wide the ring unfolds. At 0 it swings through about a third of its travel on the folded side and stays a knot, 0.06 the opening is a little wider, and at 1 it goes from the closed knot to the open lace and back.
//
// The ring. The mechanism is solved once, in closed form. A unit is two congruent links pinned together at a pivot O. Each link is a rigid V at O: its two arms are the same length, the angle between them is 180 degrees less m times 360/N, and its two ends are pins shared with the units m places before and after. The pivots stand on N rays 360/N degrees apart and the pins on the rays half way between. One angle, w, opens the ring: the pivot is at radius R cos w, the outer pin at R cos(h - w) and the inner at R cos(h + w), with h = 180 m / N degrees. The centre of the ring and the three pins of a link stay on one circle whatever w is, which is why every arm stays R sin h long and every pin is where the units that share it need it, from the flat ring at w = 0 to the pins closing on the centre at w = 90 degrees less h. Nothing is relaxed or stepped. Over N from 5 to 16 and every m the arm lengths agree to a millionth of a LED.
//
// The drawing. A link is gold at its outer end and teal at its inner end with a pale metal highlight at the pivot, and each arm is a rounded segment about two LEDs thick whose profile, shading and colour ramp are baked into tables, a little thinner when many arms crowd the panel. Only the slanted strip an arm covers is walked, and each LED in it costs a projection, a squared distance and a table read. The pins are white dots. Behind them lies a dark ultramarine with a soft glow at the centre of each ring, a tall oval when one ring stands alone. The rings fold every 11.3, 13.1, 14.9 and 17.3 s with slower swings every 43.8, 51.1, 38.0 and 47.2 s, and turn once in about 98, 130, 113 and 148 s, so the picture never comes back the same.
//
// The device twin, scissor-ring.h, draws the same frames: the clocks count microseconds in 32 bits, the pins come from a 1024-step sine read with linear interpolation in Q14, the arms are in Q8 LEDs, and nothing in a frame is random or floating point.

const W = 64;
const H = 128;

// sine in Q14, 1024 steps a turn and one more entry for the interpolation
const SIN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// angles are 16-bit turns
function sinq(p) {
  p &= 0xffff;
  const i = p >> 6, f = p & 63;
  return (SIN[i] * (64 - f) + SIN[i + 1] * f) >> 6;
}
const cosq = (p) => sinq(p + 16384);

const sstep = (x) => {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};
// An arm's cross-section by squared distance: index = d2 >> 11 with d2 in Q8 LEDs squared,
// coverage 0..256 and a shade that brightens along the middle. Three sizes for three arm lengths,
// half widths 0.9, 1.05 and 1.25 LED, soft over 1.0.
const HALF = [0.9, 1.05, 1.25];
const COV = new Uint16Array(3 * 256);
const SHD = new Uint16Array(3 * 256);
for (let l = 0; l < 3; l++)
  for (let i = 0; i < 256; i++) {
    const d = Math.sqrt((i + 0.5) * 2048) / 256;
    COV[l * 256 + i] = Math.round(256 * (1 - sstep((d - (HALF[l] - 0.5)) / 1.0)));
    SHD[l * 256 + i] = Math.round(150 + 106 * (1 - Math.pow(Math.min(1, d / (HALF[l] + 0.15)), 1.5)));
  }
// shade times coverage, so a LED becomes p * (256 - coverage) + colour * SHA
const SHA = new Uint16Array(3 * 256);
for (let i = 0; i < 3 * 256; i++) SHA[i] = (SHD[i] * COV[i] + 128) >> 8;
// how far an arm's profile reaches, in Q8 LEDs, by size
const ARM_R = [370, 410, 460];
// A pin's disc by squared distance: index = d2 >> 10. Radius 0.75, 1.1 and 1.45 LED for a pivot, none, 0.8 and 1.2 for an end.
const PIVOT = new Uint16Array(3 * 256);
const TIP = new Uint16Array(3 * 256);
{
  const PR = [0.75, 1.1, 1.45], TR = [0, 0.8, 1.2];
  for (let l = 0; l < 3; l++)
    for (let i = 0; i < 256; i++) {
      const d = Math.sqrt((i + 0.5) * 1024) / 256;
      PIVOT[l * 256 + i] = Math.round(256 * (1 - sstep((d - (PR[l] - 0.5)) / 1.0)));
      TIP[l * 256 + i] = TR[l] > 0 ? Math.round(256 * (1 - sstep((d - (TR[l] - 0.5)) / 1.0))) : 0;
    }
}
// colour along an arm from the pivot (0) to its pin (63): [0] gold ends, [1] teal ends
const CT = new Uint8Array(2 * 64 * 3);
{
  const PALE = [[255, 244, 196], [196, 248, 238]];
  const END = [[240, 168, 30], [0, 196, 188]];
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < 64; i++) {
      const w = Math.round(256 * sstep(i / 40));
      for (let c = 0; c < 3; c++) CT[(k * 64 + i) * 3 + c] = PALE[k][c] + (((END[k][c] - PALE[k][c]) * w) >> 8);
    }
}
// the glow behind each ring by squared distance over its radius, index 0 at the centre
const GLOW = new Uint8Array(256 * 3);
{
  const GC = [12, 54, 104];
  for (let i = 0; i < 256; i++) {
    let g = 255 - i;
    g = (g * g) >> 8;
    g = (g * (g + 255)) >> 9;
    for (let c = 0; c < 3; c++) GLOW[i * 3 + c] = (GC[c] * g) >> 8;
  }
}
const BG = [3, 6, 28];

// where the rings stand: centre row and radius in LEDs, for 1 to 4 rings
const LAY_CY = [[64], [34, 98], [22, 63, 105], [19, 48, 79, 110]];
const LAY_S = [[29], [29, 26], [19, 16, 20], [13, 11, 14, 12]];
// clock rates, per microsecond in 2^32 a turn: folds, slow swings, turns
const RATE_A = [380, 328, 288, 248];
const RATE_B = [98, 84, 113, 91];
const RATE_T = [44, 33, 38, 29];
const TURN_SIGN = [1, -1, 1, -1];

function newState() {
  return {
    N: 0, m: 0, T: 0, h16: 0,
    span14: 0, uhi15: 0,
    fa: Uint32Array.of(0x0c4e3a71, 0x8c07d4e5, 0x51a9c20b, 0xd3e6718f),
    fb: Uint32Array.of(0x2a7e90c3, 0x07f1a5d9, 0x9a3c6e47, 0xe18b2f05),
    th: Uint32Array.of(0x13579bdf, 0xbd5f3a79, 0x6c0e2a41, 0xf2a1d8c3),
    rayO: new Int32Array(16), rayP: new Int32Array(16),
    ox: new Int32Array(64), oy: new Int32Array(64),
    xx: new Int32Array(64), xy: new Int32Array(64),
    yx: new Int32Array(64), yy: new Int32Array(64),
    armLen: new Int32Array(4), rcpL: new Int32Array(4), invL: new Int32Array(4), lvl: new Int32Array(4),
    own: new Uint8Array(H), dy2: new Int32Array(H), invR2: new Int32Array(4),
    buf: new Uint8Array(W * H * 3),
  };
}

// the half-step rays of a ring of N units whose links reach over m of them
function setRays(st, N, m) {
  st.N = N;
  st.m = m;
  st.h16 = ((m << 15) / N) | 0;
  for (let k = 0; k < N; k++) {
    st.rayO[k] = ((k << 16) / N) | 0;
    st.rayP[k] = (((2 * k + m) << 15) / N) | 0;
  }
}

// which ring owns each row and how far it is from that ring's centre, and the glow radius of each ring
function setLayout(st, T) {
  st.T = T;
  const cy = LAY_CY[T - 1], s = LAY_S[T - 1];
  for (let y = 0; y < H; y++) {
    let o = 0;
    for (let i = 0; i + 1 < T; i++) {
      const edge = (cy[i] + s[i] + cy[i + 1] - s[i + 1]) >> 1;
      if (y >= edge) o = i + 1;
    }
    st.own[y] = o;
    const d = 2 * y + 1 - 2 * cy[o];
    st.dy2[y] = (d * d * (T === 1 ? 4 : 16)) >> 4;
  }
  for (let i = 0; i < T; i++) {
    const R = ((s[i] * 5) >> 2) + 3;
    st.invR2[i] = ((255 << 16) / (4 * R * R)) | 0;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [6, 2, 1, 0.06];
  let N = Math.floor(kv[0] + 0.5);
  N = N < 6 ? 6 : N > 16 ? 16 : N;
  const kq = Math.floor((kv[1] < 0.5 ? 0.5 : kv[1] > 3 ? 3 : kv[1]) * 65536 + 0.5);
  let m = Math.floor((kq * N + 205887) / 411775);
  const mMax = (N - 1) >> 1;
  m = m < 1 ? 1 : m > mMax ? mMax : m;
  let T = Math.floor(kv[2] + 0.5);
  T = T < 1 ? 1 : T > 4 ? 4 : T;
  const reach = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const r14 = Math.floor(reach * 16384 + 0.5);
  st.span14 = 5900 + ((r14 * 10484) >> 14);
  st.uhi15 = 27500 + ((r14 * 5268) >> 14);
  if (N !== st.N || m !== st.m) setRays(st, N, m);
  if (T !== st.T) setLayout(st, T);

  const us = Math.round(dt * 1e6);
  for (let i = 0; i < 4; i++) {
    st.fa[i] = (st.fa[i] + Math.imul(us, RATE_A[i])) >>> 0;
    st.fb[i] = (st.fb[i] + Math.imul(us, RATE_B[i])) >>> 0;
    st.th[i] = (st.th[i] + Math.imul(us, TURN_SIGN[i] * RATE_T[i])) >>> 0;
  }

  // the pins of every ring from its unfolding angle
  const h16 = st.h16, wmax = 16384 - h16;
  const whi = ((wmax * 940) / 1000) | 0, wlo = ((wmax * 80) / 1000) | 0;
  const cyL = LAY_CY[T - 1], sL = LAY_S[T - 1];
  for (let i = 0; i < T; i++) {
    const wave = (sinq(st.fa[i] >>> 16) * 10 + sinq(st.fb[i] >>> 16) * 6) >> 4;
    const s15 = wave + 16384;
    const u15 = st.uhi15 - ((st.uhi15 * ((st.span14 * s15) >> 14)) >> 15);
    const w = wlo + (((whi - wlo) * u15) >> 15);
    const S8 = sL[i] * 256, cx8 = 32 * 256, cy8 = cyL[i] * 256;
    const rho = (S8 * cosq(w)) >> 14;
    const rX = (S8 * cosq(h16 - w)) >> 14;
    const rY = (S8 * cosq(h16 + w)) >> 14;
    const len = (S8 * sinq(h16)) >> 14;
    const L = len < 512 ? 512 : len;
    st.armLen[i] = L;
    st.rcpL[i] = ((1 << 24) / L) | 0;
    st.invL[i] = ((63 << 16) / L) | 0;
    let l = len >= 1536 ? 2 : len >= 896 ? 1 : 0;
    const load = (T * N * len) >> 8;
    if (l > 0 && load > 560) l--;
    if (l > 0 && load > 800) l--;
    st.lvl[i] = l;
    const th = st.th[i] >>> 16;
    const b = i * 16;
    for (let k = 0; k < N; k++) {
      const po = th + st.rayO[k], pp = th + st.rayP[k];
      const co = cosq(po), so = sinq(po), cp = cosq(pp), sp = sinq(pp);
      st.ox[b + k] = cx8 + ((rho * co) >> 14);
      st.oy[b + k] = cy8 + ((rho * so) >> 14);
      st.xx[b + k] = cx8 + ((rX * cp) >> 14);
      st.xy[b + k] = cy8 + ((rX * sp) >> 14);
      st.yx[b + k] = cx8 + ((rY * cp) >> 14);
      st.yy[b + k] = cy8 + ((rY * sp) >> 14);
    }
  }
}

// One arm, a rounded segment from the pivot (ax, ay) to a pin (px, py), all in Q8 LEDs,
// L its length with rL = 2^24 / L and iL = 63 * 2^16 / L, kind 0 gold or 1 teal. Each row is
// walked only across the slanted strip the arm covers, found from the arm's direction
// (ux, uy) in Q12 by a slope and a half width, so the arm costs two divides and no more.
function drawArm(buf, ax, ay, px, py, L, rL, iL, kind, lvl) {
  const ux = ((px - ax) * rL) >> 12, uy = ((py - ay) * rL) >> 12;
  const R = ARM_R[lvl], M = 6;
  const aux = ux < 0 ? -ux : ux, auy = uy < 0 ? -uy : uy;
  const usePerp = auy >= 1024, useAlong = aux >= 1024;
  let slopeP = 0, wP = 0, slopeA = 0, cLo = 0, cHi = 0;
  if (usePerp) {
    const rc = ((1 << 24) / auy) | 0;
    const q = (ux * rc) >> 12;
    slopeP = uy < 0 ? -q : q;
    wP = (R * rc) >> 12;
  }
  if (useAlong) {
    const rc = ((1 << 24) / aux) | 0;
    const q = (uy * rc) >> 12;
    const q1 = (R * rc) >> 12, q2 = ((L + R) * rc) >> 12;
    if (ux > 0) {
      slopeA = q;
      cLo = -q1;
      cHi = q2;
    } else {
      slopeA = -q;
      cLo = -q2;
      cHi = q1;
    }
  }
  let y0 = ((ay < py ? ay : py) - R) >> 8, y1 = ((ay > py ? ay : py) + R) >> 8;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > H - 1 ? H - 1 : y1;
  const ct = kind * 192, tb = lvl * 256;
  const dA = ux * 256, dP = uy * 256;
  for (let y = y0; y <= y1; y++) {
    const ry = (y << 8) + 128 - ay;
    let lo = -1073741824, hi = 1073741824;
    if (usePerp) {
      const c = (ry * slopeP) >> 12;
      lo = c - wP;
      hi = c + wP;
    }
    if (useAlong) {
      const d = (ry * slopeA) >> 12;
      if (cLo - d > lo) lo = cLo - d;
      if (cHi - d < hi) hi = cHi - d;
    }
    let xs = (ax + lo - 128 - M) >> 8, xe = ((ax + hi - 128 + M) >> 8) + 1;
    xs = xs < 0 ? 0 : xs;
    xe = xe > W - 1 ? W - 1 : xe;
    const rx = (xs << 8) + 128 - ax;
    let al = rx * ux + ry * uy, pe = ry * ux - rx * uy;
    let o = (y * W + xs) * 3;
    for (let x = xs; x <= xe; x++, al += dA, pe -= dP, o += 3) {
      const along = al >> 12, perp = pe >> 12;
      let da = 0;
      if (along < 0) da = along;
      else if (along > L) da = along - L;
      const idx = (da * da + perp * perp) >> 11;
      if (idx > 255) continue;
      const a = COV[tb + idx];
      if (a === 0) continue;
      const sa = SHA[tb + idx], ia = 256 - a;
      const ac = along < 0 ? 0 : along > L ? L : along;
      let t = (ac * iL) >> 16;
      t = t > 63 ? 63 : t;
      const c = ct + t * 3;
      buf[o] = (buf[o] * ia + CT[c] * sa) >> 8;
      buf[o + 1] = (buf[o + 1] * ia + CT[c + 1] * sa) >> 8;
      buf[o + 2] = (buf[o + 2] * ia + CT[c + 2] * sa) >> 8;
    }
  }
}

// a white pin at (cx, cy) in Q8 LEDs with a disc profile
function drawPin(buf, cx, cy, tab, tb) {
  const x0 = Math.max(0, (cx - 512) >> 8), x1 = Math.min(W - 1, (cx + 512) >> 8);
  const y0 = Math.max(0, (cy - 512) >> 8), y1 = Math.min(H - 1, (cy + 512) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx;
      const idx = (dx * dx + dy * dy) >> 10;
      if (idx > 255) continue;
      const a = tab[tb + idx];
      if (a === 0) continue;
      const o = (y * W + x) * 3;
      buf[o] += ((255 - buf[o]) * a) >> 8;
      buf[o + 1] += ((255 - buf[o + 1]) * a) >> 8;
      buf[o + 2] += ((255 - buf[o + 2]) * a) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.N) update(0, null, params);
  const st = params.st;
  const N = st.N, m = st.m, T = st.T, buf = st.buf;

  // ground and glow
  let o = 0;
  for (let y = 0; y < H; y++) {
    const r = st.own[y], dy2 = st.dy2[y], inv = st.invR2[r];
    for (let x = 0; x < W; x++) {
      const dx = 2 * x + 1 - 64;
      const idx = ((dx * dx + dy2) * inv) >> 16;
      if (idx > 255) {
        buf[o] = BG[0];
        buf[o + 1] = BG[1];
        buf[o + 2] = BG[2];
      } else {
        buf[o] = BG[0] + GLOW[idx * 3];
        buf[o + 1] = BG[1] + GLOW[idx * 3 + 1];
        buf[o + 2] = BG[2] + GLOW[idx * 3 + 2];
      }
      o += 3;
    }
  }

  // each ring: the arms of every link, then the pins
  for (let i = 0; i < T; i++) {
    const b = i * 16, L = st.armLen[i], rL = st.rcpL[i], iL = st.invL[i], lv = st.lvl[i];
    for (let k = 0; k < N; k++) {
      const j = b + ((k - m + N) % N);
      const ax = st.ox[b + k], ay = st.oy[b + k];
      // link 1 runs from the inner pin of the unit m back to the outer pin of this one, link 2 the other way
      drawArm(buf, ax, ay, st.yx[j], st.yy[j], L, rL, iL, 1, lv);
      drawArm(buf, ax, ay, st.xx[b + k], st.xy[b + k], L, rL, iL, 0, lv);
      drawArm(buf, ax, ay, st.xx[j], st.xy[j], L, rL, iL, 0, lv);
      drawArm(buf, ax, ay, st.yx[b + k], st.yy[b + k], L, rL, iL, 1, lv);
    }
    if (lv > 0)
      for (let k = 0; k < N; k++) {
        drawPin(buf, st.xx[b + k], st.xy[b + k], TIP, lv * 256);
        drawPin(buf, st.yx[b + k], st.yy[b + k], TIP, lv * 256);
      }
    for (let k = 0; k < N; k++) drawPin(buf, st.ox[b + k], st.oy[b + k], PIVOT, lv * 256);
  }

  let q = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      display.setPixel(x, y, buf[q], buf[q + 1], buf[q + 2]);
      q += 3;
    }
}
