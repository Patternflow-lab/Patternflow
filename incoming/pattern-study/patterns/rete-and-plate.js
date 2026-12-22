// ===== Patternflow pattern =====
// Title:   Rete and Plate
// Family:  astrolabe
// Idea:    A brass planispheric astrolabe seen face on, a fixed plate engraved with the stereographic grid of one latitude under a turning rete of star pointers and an off-centre ecliptic ring that carries the Sun, while the latitude drifts so every circle of the grid changes shape and the glass between the circles breathes pane by pane.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the planispheric astrolabe with plate and rete (Hellenistic origin, brought to its classical form by Islamic makers, years from memory); the stereographic projection from the south celestial pole, which keeps every circle of the sphere a circle (Hipparchus, from memory); the glass panes and the drawing original, pattern round 340
// Round:   340
// ===============================
// @matrix 64x128
// @knobs Latitude=26..80, Pointers=4..16, Obliquity=23..66, Altitudes=12..24
//
// Knob 1: Latitude. The latitude the plate is engraved for, in degrees. The horizon is the circle with its centre cot(latitude) above the pole and radius csc(latitude), so at 26, the opening, it is a flat arc 10 LED under the pole with the zenith 28 LED above it, and the circles of equal altitude are wide ovals; at 80 the horizon has almost closed onto the equator and the circles stand round the pole like the rings of a target. The latitude never rests: two slow sines (98 s and 153 s, plus or minus 3.6 and 4.0 degrees) move it round the knob, so the grid is slowly bending all the time.
// Knob 2: Pointers. How many stars the rete carries: 4 at the opening, up to 16. Each star is a thin bowed arm from the hub ending in a teardrop pointer, fixed in the rete's own frame at a place drawn once, and the knob fades them in one at a time, a whole pointer for each whole number.
// Knob 3: Obliquity. The tilt of the ecliptic, 23 degrees at the opening up to 66. The ring is a circle of radius sec(tilt) with its centre tan(tilt) off the hub, tangent to both tropics, so a larger tilt swings it further out and grows it past the frame (a radius of 108 LED at 66, against 48 at 23). The tropics move with it: Cancer shrinks from 29 LED to 9 and Capricorn runs out of the frame. A sine of 70 s moves the tilt plus or minus 2.2 degrees round the knob.
// Knob 4: Altitudes. The spacing of the circles of equal altitude, 12 degrees at the opening (seven circles between the horizon and the zenith) and 24 at the far end (three). The bands of sky between them follow the spacing, and each band is cut into twelve bearings by the arcs through the zenith, so the number of panes goes from 96 to 48.
//
// The picture. The plate is a dark blue disc edged by the tropic of Capricorn, with the Cancer circle, the equator, the horizon, the altitude circles, five arcs of equal bearing and the meridian cut into it in muted brass, the two tropics heaviest, and a scale of short bars round its limb every 5 degrees. The rete lies on top in brighter gold and bronze: thin arms and teardrops, a ring with a bar every 10 degrees, the hub, and a cream Sun bead on the ring. A shadow one LED down and to the right keeps the rete's gold off the panes.
//
// The projection. Every circle is a circle. With the equator at radius 1, the tropics are at tan(45 - e/2) and tan(45 + e/2), the almucantar of altitude h cuts the meridian at tan((h - latitude)/2) and cot((h + latitude)/2), and the bearing circles all pass through the zenith and the nadir. Half-angle tangents come from a sine table of 4096 steps built from an odd polynomial, so the JavaScript and the C++ read one table and no libm call is made.
//
// The panes. Each cell of sky, a band of altitude times one of twelve bearings, is a pane of glass with its own level, drawn from two clocks of 18 to 119 s, and a tint that slides between two of three ramps (blue to teal, indigo to violet, teal to green) on a clock of 60 to 358 s. The ground below the horizon is twelve dimmer panes. The rete turns once in about 120 s, speeding and slowing on two sines of 31 s and 47 s, and the Sun goes round its ring in about 38 s, quickening and slowing on a sine of 23 s.
//
const W = 64;
const H = 128;
const N = W * H;
const PX = 256; // the pole, Q3 LED (32.0)
const PY = 640; // 80.0
const SCQ = 352; // LED a plate unit (44), times 8
const NS = 16; // star pointers
const PAMP = 200; // how far a pane's level swings

// sine in Q14, 4096 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) {
  const j = i & 4095;
  const q = j >> 10;
  const f = j & 1023;
  const t = (q & 1 ? 1024 - f : f) << 4;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}
// sine of an angle in 65536ths of a turn, Q14, interpolated
function sinq(a) {
  a &= 65535;
  const i = a >> 4, f = a & 15;
  const s0 = SIN[i];
  return s0 + (((SIN[i + 1] - s0) * f) >> 4);
}
const cosq = (a) => sinq(a + 16384);

// the soft edge of a line or disc: 255 at 1 LED inside, 0 at 1 LED outside (Q3 steps)
const EDG = new Int32Array(17);
for (let u = 0; u <= 16; u++) EDG[u] = 255 - ((255 * u * u * (48 - 2 * u)) >> 12);

// square root for the spans of a row: a table of 256 steps over the top byte of the number and a
// straight line between two steps. It is the floor of the true root or one less, for every number
// to 6e8. The callers add a unit of margin, so a span never loses the LED at its edge.
const RSQ = new Int32Array(258);
for (let i = 0; i <= 255; i++) {
  let n = (i * 16777216) >>> 0, r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  RSQ[i] = r;
}
RSQ[256] = 65536;
RSQ[257] = 65536;
function rsq(n) {
  if (n < 2) return n;
  const s = Math.clz32(n) & ~1;
  const m = (n << s) >>> 0;
  const i = m >>> 24, f = (m >>> 16) & 255;
  const r = RSQ[i] + (((RSQ[i + 1] - RSQ[i]) * f) >> 8);
  return r >> (s >> 1);
}

// integer square root: a power-of-two guess above it and three Newton steps
function isq(n) {
  if (n < 2) return n;
  let x = 1 << ((33 - Math.clz32(n)) >> 1);
  x = (x + ((n / x) | 0)) >> 1;
  x = (x + ((n / x) | 0)) >> 1;
  x = (x + ((n / x) | 0)) >> 1;
  return x;
}

// the panes: every cell of the sky, a band of altitude times a sector of bearing, is a pane of glass
// with a level that breathes on two clocks of its own, and a tint it keeps
const NB = 9, NSEC = 12, NCELL = NB * NSEC + NSEC;
const PR1 = new Int32Array(NCELL), PR2 = new Int32Array(NCELL), PR3 = new Int32Array(NCELL), PTA = new Uint8Array(NCELL), PTB = new Uint8Array(NCELL);
const PI1 = new Uint32Array(NCELL), PI2 = new Uint32Array(NCELL), PI3 = new Uint32Array(NCELL);
// three ramps from level to colour: blue to teal, indigo to violet, teal to green
const RAMP = new Uint8Array(3 * 256 * 3);
{
  const K = [
    [[0, 2, 5, 18], [70, 6, 14, 48], [140, 12, 36, 98], [200, 18, 70, 132], [255, 40, 120, 160]],
    [[0, 3, 4, 18], [70, 10, 8, 46], [140, 34, 16, 92], [200, 64, 28, 124], [255, 100, 48, 150]],
    [[0, 2, 6, 16], [70, 5, 18, 42], [140, 8, 46, 80], [200, 14, 84, 108], [255, 36, 130, 134]],
  ];
  for (let v = 0; v < 3; v++)
    for (let i = 0; i < 256; i++) {
      let k = 0;
      while (k < 3 && i > K[v][k + 1][0]) k++;
      const a = K[v][k], b = K[v][k + 1];
      const f = (((i - a[0]) << 8) / (b[0] - a[0])) | 0;
      for (let c = 0; c < 3; c++) RAMP[(v * 256 + i) * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
    }
}
{
  let sd = 0x7f4a7c15;
  const rn = () => {
    sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
    return sd >>> 8;
  };
  for (let c = 0; c < NCELL; c++) {
    PR1[c] = 36 + (rn() % 150);
    PR2[c] = 45 + (rn() % 190);
    PR3[c] = 12 + (rn() % 60);
    PTA[c] = rn() % 3;
    PTB[c] = (PTA[c] + 1 + (rn() & 1)) % 3;
    PI1[c] = (rn() & 4095) << 20;
    PI2[c] = (rn() & 4095) << 20;
    PI3[c] = (rn() & 4095) << 20;
  }
}

// colours
const LIMB = [40, 28, 13];
const BRASS = [184, 152, 80];
// rete classes: 0 arm, 1 ring, 2 pointer, 3 sun, 4 hub
const RCOL = [[214, 122, 48], [244, 182, 70], [255, 232, 168], [255, 246, 214], [246, 184, 72]];
const RCOLP = RCOL.map((c) => (c[0] << 16) | (c[1] << 8) | c[2]);
const BRASSP = (BRASS[0] << 16) | (BRASS[1] << 8) | BRASS[2];

// the stars of the rete, fixed: place in the rete's frame (Q12 plate units), how the arm bows, the pointer's size
const SX = new Int32Array(NS), SY = new Int32Array(NS), BOW = new Int32Array(NS), BUL = new Int32Array(NS), HUBF = new Int32Array(NS);
{
  let sd = 0x9e3779b9;
  const rn = () => {
    sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
    return sd >>> 8;
  };
  for (let j = 0; j < NS; j++) {
    const a = (j * 49472 + (rn() & 1023) - 512) & 65535;
    const u = (j * 37345 + (rn() & 2047)) & 65535;
    const r = 1400 + ((u * 3900) >> 16);
    SX[j] = (r * cosq(a)) >> 14;
    SY[j] = (r * sinq(a)) >> 14;
    let b = ((rn() & 255) - 128) * 9;
    if (b > -300 && b < 300) b = b < 0 ? -300 : 300;
    BOW[j] = b;
    BUL[j] = 24 + (rn() % 3) * 4;
    HUBF[j] = ((485 << 12) / isq(SX[j] * SX[j] + SY[j] * SY[j])) | 0;
  }
}

function newState() {
  return {
    ready: true,
    lat: 0, nst: 0, eps: 0, alt: 0, phi: 0, epsq: 0, nf: 0,
    pL1: 0x2f6b1c4d, pL2: 0x91c3e07b, pE: 0x5a1d93f2,
    rt: 0x13579bdf, m1: 0x6a09e667, m2: 0x3c6ef372,
    sn: 0x510e527f, m3: 0x1f83d9ab,
    PL: new Uint8Array(N), RT: new Uint8Array(N), RC: new Uint8Array(N), SH: new Uint8Array(N),
    HX2: new Int32Array(32), CS1: new Int32Array(32), CS2: new Int32Array(32), hy: 0, hr2: 0,
    pa: Uint32Array.from(PI1), pb: Uint32Array.from(PI2), pc: Uint32Array.from(PI3), PCK: new Int32Array(NCELL),
    ACY: new Int32Array(16), ACR: new Int32Array(16), QB: new Int32Array(16),
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [26, 4, 23, 12];
  const lat = kv[0] < 26 ? 26 : kv[0] > 80 ? 80 : kv[0];
  const nst = kv[1] < 4 ? 4 : kv[1] > 16 ? 16 : kv[1];
  const eps = kv[2] < 23 ? 23 : kv[2] > 66 ? 66 : kv[2];
  const alt = kv[3] < 12 ? 12 : kv[3] > 24 ? 24 : kv[3];

  const us = Math.round(dt * 1e6);
  st.pL1 = (st.pL1 + Math.imul(us, 44)) >>> 0;
  st.pL2 = (st.pL2 + Math.imul(us, 28)) >>> 0;
  st.pE = (st.pE + Math.imul(us, 61)) >>> 0;
  st.m1 = (st.m1 + Math.imul(us, 139)) >>> 0;
  st.m2 = (st.m2 + Math.imul(us, 91)) >>> 0;
  st.m3 = (st.m3 + Math.imul(us, 187)) >>> 0;
  for (let c = 0; c < NCELL; c++) {
    st.pa[c] = (st.pa[c] + Math.imul(us, PR1[c])) >>> 0;
    st.pb[c] = (st.pb[c] + Math.imul(us, PR2[c])) >>> 0;
    st.pc[c] = (st.pc[c] + Math.imul(us, PR3[c])) >>> 0;
  }
  st.rt = (st.rt + Math.imul(us, 36 + ((14 * sinq(st.m1 >>> 16)) >> 14) + ((9 * sinq(st.m2 >>> 16)) >> 14))) >>> 0;
  st.sn = (st.sn + Math.imul(us, 112 + ((40 * sinq(st.m3 >>> 16)) >> 14))) >>> 0;

  let phi = Math.floor(lat * 182.0444 + 0.5) + ((655 * sinq(st.pL1 >>> 16)) >> 14) + ((728 * sinq(st.pL2 >>> 16)) >> 14);
  phi = phi < 2548 ? 2548 : phi > 15838 ? 15838 : phi;
  let eq = Math.floor(eps * 182.0444 + 0.5) + ((400 * sinq(st.pE >>> 16)) >> 14);
  eq = eq < 3640 ? 3640 : eq > 12743 ? 12743 : eq;
  st.phi = phi;
  st.epsq = eq;
  st.alt = Math.floor(alt * 182.0444 + 0.5);
  st.nf = Math.floor(nst * 256);
}

const q3 = (v12) => (v12 * SCQ) >> 12;

// a colour is one word, 0xRRGGBB. Red and blue go through a multiply together, green alone.
// mix: col toward tcol by a/256. shade: col times k/256.
function mix(col, tcol, a) {
  const na = 256 - a;
  const rb = ((((col & 0xff00ff) * na + (tcol & 0xff00ff) * a) >>> 8) & 0xff00ff) >>> 0;
  const g = ((((col >> 8) & 255) * na + ((tcol >> 8) & 255) * a) >> 8) & 255;
  return rb | (g << 8);
}
function shade(col, k) {
  const rb = ((((col & 0xff00ff) * k) >>> 8) & 0xff00ff) >>> 0;
  const g = (((col >> 8) & 255) * k >> 8) & 255;
  return rb | (g << 8);
}

// one LED of a drawn shape. mode 0: a plate line. mode 1: an arc of the grid, a quarter as bright outside the
// horizon. mode 2: the rete, which keeps its own alpha and class and throws a shadow one LED down and right.
function put(st, mode, x, y, v, cls) {
  const i = y * W + x;
  if (mode === 2) {
    if (v > st.RT[i]) {
      st.RT[i] = v;
      st.RC[i] = cls;
      if (x < W - 1 && y < H - 1 && v > st.SH[i + W + 1]) st.SH[i + W + 1] = v;
    }
    return;
  }
  if (mode === 1) {
    const dx = x * 8 + 4 - PX, dy = y * 8 + 4 - st.hy;
    if (dx * dx + dy * dy >= st.hr2) v >>= 2;
  }
  if (v > st.PL[i]) st.PL[i] = v;
}

// one circle line: xc, yc, R, half-width in Q3, the edge softened by 2^soft
function circ(st, mode, cls, xc, yc, R, hw, soft, amp) {
  if (R < 16 || R > 24000) return;
  const reach = hw + (8 << soft);
  const ro = R + reach, ri = R - reach;
  const ro2 = ro * ro, ri2 = ri > 0 ? ri * ri : 0;
  const R2 = R * R;
  // the frame wholly inside the ring's hole, or wholly clear of it: nothing to draw
  {
    const fx = Math.max(xc, W * 8 - xc), fy = Math.max(yc, H * 8 - yc);
    if (ri > 0 && fx * fx + fy * fy < ri2) return;
    const nx = xc < 0 ? -xc : xc > W * 8 ? xc - W * 8 : 0, ny = yc < 0 ? -yc : yc > H * 8 ? yc - H * 8 : 0;
    if (nx * nx + ny * ny > ro2) return;
  }
  const inv = (16777216 / (2 * R)) | 0;
  const ya = Math.max(0, ((yc - ro) >> 3) - 1), yb = Math.min(H - 1, ((yc + ro) >> 3) + 1);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 8 + 4 - yc;
    const dy2 = dy * dy;
    if (dy2 > ro2) continue;
    const ho = rsq(ro2 - dy2) + 1;
    let s0 = xc - ho, s1 = xc + ho, t0 = 1, t1 = 0;
    if (dy2 < ri2) {
      const hi = Math.max(0, rsq(ri2 - dy2) - 1);
      s1 = xc - hi;
      t0 = xc + hi;
      t1 = xc + ho;
    }
    for (let pass = 0; pass < 2; pass++) {
      const a = pass ? t0 : s0, b = pass ? t1 : s1;
      if (pass && t0 > t1) break;
      const x0 = Math.max(0, (a + 3) >> 3), x1 = Math.min(W - 1, (b - 4) >> 3);
      for (let x = x0; x <= x1; x++) {
        const dx = x * 8 + 4 - xc;
        let e = ((dx * dx + dy2 - R2) * inv) >> 24;
        if (e < 0) e = -e;
        e = (e - hw) >> soft;
        if (e < 8) put(st, mode, x, y, ((e <= -8 ? 255 : EDG[e + 8]) * amp) >> 8, cls);
      }
    }
  }
}

// a filled disc, edge softened by 2^soft
function disc(st, mode, cls, xc, yc, r, soft, amp) {
  const reach = r + (8 << soft);
  const R2 = r * r;
  const inv = (16777216 / (2 * r)) | 0;
  const reach2 = reach * reach;
  const ya = Math.max(0, ((yc - reach) >> 3) - 1), yb = Math.min(H - 1, ((yc + reach) >> 3) + 1);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 8 + 4 - yc;
    const dy2 = dy * dy;
    if (dy2 > reach2) continue;
    const ho = rsq(reach2 - dy2) + 1;
    const x0 = Math.max(0, (xc - ho + 3) >> 3), x1 = Math.min(W - 1, (xc + ho - 4) >> 3);
    for (let x = x0; x <= x1; x++) {
      const dx = x * 8 + 4 - xc;
      const e = (((dx * dx + dy2 - R2) * inv) >> 24) >> soft;
      if (e < 8) put(st, mode, x, y, ((e <= -8 ? 255 : EDG[e + 8]) * amp) >> 8, cls);
    }
  }
}

// a straight line of half-width hw0 at a and hw1 at b (Q3), seen along its longer axis
function seg(st, mode, cls, ax, ay, bx, by, hw0, hw1, amp) {
  let dx = bx - ax, dy = by - ay;
  const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  if (adx === 0 && ady === 0) return;
  const EXT = 4;
  // wholly outside the frame, with the reach of the line: nothing to draw
  const rch = ((Math.max(hw0, hw1) + 8) * 3 >> 1) + 8;
  if (Math.max(ax, bx) < -rch || Math.min(ax, bx) > W * 8 + rch || Math.max(ay, by) < -rch || Math.min(ay, by) > H * 8 + rch) return;
  if (adx >= ady) {
    if (dx < 0) {
      let t = ax; ax = bx; bx = t;
      t = ay; ay = by; by = t;
      t = hw0; hw0 = hw1; hw1 = t;
      dx = -dx; dy = -dy;
    }
    const len = (dx * 3937 + ady * 1629) >> 12;
    const cf = ((dx << 12) / len) | 0;
    const inv = (65536 / dx) | 0;
    const slope = dy * inv;
    const x0 = Math.max(0, (ax - EXT) >> 3), x1 = Math.min(W - 1, (bx + EXT) >> 3);
    for (let px = x0; px <= x1; px++) {
      const xq = px * 8 + 4;
      if (xq < ax - EXT || xq > bx + EXT) continue;
      const yl = ay + (((xq - ax) * slope) >> 16);
      let t = (xq - ax) * inv;
      t = t < 0 ? 0 : t > 65536 ? 65536 : t;
      const hw = hw0 + (((hw1 - hw0) * t) >> 16);
      const vr = ((hw + 8) * 3) >> 1;
      const ya = Math.max(0, (yl - vr) >> 3), yb = Math.min(H - 1, (yl + vr) >> 3);
      for (let py = ya; py <= yb; py++) {
        let v = py * 8 + 4 - yl;
        if (v < 0) v = -v;
        const e = ((v * cf) >> 12) - hw;
        if (e < 8) put(st, mode, px, py, ((e <= -8 ? 255 : EDG[e + 8]) * amp) >> 8, cls);
      }
    }
  } else {
    if (dy < 0) {
      let t = ax; ax = bx; bx = t;
      t = ay; ay = by; by = t;
      t = hw0; hw0 = hw1; hw1 = t;
      dx = -dx; dy = -dy;
    }
    const len = (dy * 3937 + adx * 1629) >> 12;
    const cf = ((dy << 12) / len) | 0;
    const inv = (65536 / dy) | 0;
    const slope = dx * inv;
    const y0 = Math.max(0, (ay - EXT) >> 3), y1 = Math.min(H - 1, (by + EXT) >> 3);
    for (let py = y0; py <= y1; py++) {
      const yq = py * 8 + 4;
      if (yq < ay - EXT || yq > by + EXT) continue;
      const xl = ax + (((yq - ay) * slope) >> 16);
      let t = (yq - ay) * inv;
      t = t < 0 ? 0 : t > 65536 ? 65536 : t;
      const hw = hw0 + (((hw1 - hw0) * t) >> 16);
      const vr = ((hw + 8) * 3) >> 1;
      const xa = Math.max(0, (xl - vr) >> 3), xb = Math.min(W - 1, (xl + vr) >> 3);
      for (let px = xa; px <= xb; px++) {
        let v = px * 8 + 4 - xl;
        if (v < 0) v = -v;
        const e = ((v * cf) >> 12) - hw;
        if (e < 8) put(st, mode, px, py, ((e <= -8 ? 255 : EDG[e + 8]) * amp) >> 8, cls);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready || !params.st.phi) update(0, null, params);
  const st = params.st;
  const PL = st.PL, RT = st.RT, RC = st.RC, SH = st.SH, HX2 = st.HX2, CS1 = st.CS1, CS2 = st.CS2, PCK = st.PCK;
  PL.fill(0);
  RT.fill(0);
  SH.fill(0);

  const phi = st.phi, eq = st.epsq;
  const Sp = sinq(phi), Cp = cosq(phi);
  const Se = sinq(eq), Ce = cosq(eq);

  // ---- the plate -------------------------------------------------------
  // horizon: centre (0, cot phi), radius csc phi
  const yh12 = ((Cp << 12) / Sp) | 0;
  const rh12 = ((1 << 26) / Sp) | 0;
  const yhc = PY - q3(yh12);
  const rh = q3(rh12);
  st.hy = yhc;
  st.hr2 = rh * rh;
  circ(st, 0, 0, PX, yhc, rh, 10, 0, 235);
  const ACY = st.ACY, ACR = st.ACR, QB = st.QB;
  ACY[0] = yhc;
  ACR[0] = rh;
  let nal = 0, zyq = 0, nyq = 0, dzn = 0;

  // tropics and the equator, about the pole; the Capricorn circle is the plate's edge
  const rcan = q3((((16384 - Se) << 12) / Ce) | 0);
  const rcap = q3((((16384 + Se) << 12) / Ce) | 0);
  const req = q3(4096);
  circ(st, 0, 0, PX, PY, rcan, 10, 0, 215);
  circ(st, 0, 0, PX, PY, req, 7, 0, 150);
  circ(st, 0, 0, PX, PY, rcap, 10, 0, 215);
  circ(st, 0, 0, PX, PY, rcap + 96, 6, 0, 150);

  // circles of equal altitude: through the meridian at tan((h - phi)/2) and cot((h + phi)/2)
  for (let j = 1, h = st.alt; h < 16200; j++, h = j * st.alt) {
    const a1 = h - phi, a2 = h + phi;
    const y1 = ((sinq(a1) * 4096) / (16384 + cosq(a1))) | 0;
    const y2 = (((16384 + cosq(a2)) << 12) / sinq(a2)) | 0;
    const cyj = PY - q3((y1 + y2) >> 1), crj = q3((y2 - y1) >> 1);
    circ(st, 1, 0, PX, cyj, crj, 6, 0, j % 3 === 0 ? 190 : 130);
    ACY[j] = cyj;
    ACR[j] = crj;
    nal = j;
  }
  // circles of equal bearing: all through the zenith and the nadir
  {
    const yz12 = ((Cp << 12) / (16384 + Sp)) | 0;
    const yn12 = -((((16384 + Sp) << 12) / Cp) | 0);
    const d12 = (yz12 - yn12) >> 1, ym12 = (yz12 + yn12) >> 1;
    const ymq = PY - q3(ym12);
    zyq = PY - q3(yz12);
    nyq = PY - q3(yn12);
    dzn = (nyq - zyq) >> 1;
    for (let m = 2; m < 12; m += 2) {
      const A = m * 2731;
      const SA = sinq(A), CA = cosq(A);
      circ(st, 1, 0, PX + q3(((d12 * CA) / SA) | 0), ymq, q3(((d12 * 16384) / SA) | 0), 6, 0, m === 6 ? 130 : 100);
    }
    disc(st, 1, 0, PX, PY - q3(yz12), 18, 0, 110);
  }
  // meridian and the east-west line
  for (let x = (PX >> 3) - 2; x <= (PX >> 3) + 2; x++) {
    let e = x * 8 + 4 - PX;
    e = (e < 0 ? -e : e) - 7;
    if (e < 8 && x >= 0 && x < W) {
      const v = ((e <= -8 ? 255 : EDG[e + 8]) * 90) >> 8;
      for (let y = 0; y < H; y++) if (v > PL[y * W + x]) PL[y * W + x] = v;
    }
  }
  for (let y = (PY >> 3) - 2; y <= (PY >> 3) + 2; y++) {
    let e = y * 8 + 4 - PY;
    e = (e < 0 ? -e : e) - 7;
    if (e < 8 && y >= 0 && y < H) {
      const v = ((e <= -8 ? 255 : EDG[e + 8]) * 90) >> 8;
      for (let x = 0; x < W; x++) if (v > PL[y * W + x]) PL[y * W + x] = v;
    }
  }
  // the limb's scale: short bars every 5 degrees, longer every 30
  for (let k = 0; k < 72; k++) {
    const a = k * 910;
    const c = cosq(a), s = sinq(a);
    const r0 = rcap + 28, r1 = r0 + (k % 6 === 0 ? 52 : 28);
    seg(st, 0, 0, PX + ((r0 * c) >> 14), PY - ((r0 * s) >> 14), PX + ((r1 * c) >> 14), PY - ((r1 * s) >> 14), 5, 5, 175);
  }

  // ---- the rete --------------------------------------------------------
  const th = st.rt >>> 16;
  const ct = cosq(th), sT = sinq(th);
  const tanE12 = ((Se << 12) / Ce) | 0;
  const secE12 = ((1 << 26) / Ce) | 0;
  // ring centre in the rete frame (0, -tan eps), turned with the rete
  const ccx = PX + ((((tanE12 * sT) >> 14) * SCQ) >> 12);
  const ccy = PY - ((((-tanE12 * ct) >> 14) * SCQ) >> 12);
  const rre = q3(secE12);
  circ(st, 2, 1, ccx, ccy, rre, 8, 0, 190);
  // ecliptic scale: a bar every 10 degrees, longer every 30
  for (let k = 0; k < 36; k++) {
    const a = k * 1820 + th;
    const c = cosq(a), s = sinq(a);
    const px = ccx + ((rre * c) >> 14), py = ccy - ((rre * s) >> 14);
    const l = k % 3 === 0 ? 40 : 22;
    seg(st, 2, 1, px - ((l * c) >> 14), py + ((l * s) >> 14), px + ((l * c) >> 14), py - ((l * s) >> 14), 6, 6, 240);
  }
  // the arms and the pointers
  for (let j = 0; j < NS; j++) {
    let g = st.nf - j * 256;
    if (g <= 0) break;
    if (g > 256) g = 256;
    const sx = PX + ((((SX[j] * ct - SY[j] * sT) >> 14) * SCQ) >> 12);
    const sy = PY - ((((SX[j] * sT + SY[j] * ct) >> 14) * SCQ) >> 12);
    const ux = (SX[j] * HUBF[j]) >> 12, uy = (SY[j] * HUBF[j]) >> 12;
    const p0x = PX + ((((ux * ct - uy * sT) >> 14) * SCQ) >> 12);
    const p0y = PY - ((((ux * sT + uy * ct) >> 14) * SCQ) >> 12);
    const dxs = sx - p0x, dys = sy - p0y;
    const cx = ((p0x + sx) >> 1) - ((dys * BOW[j]) >> 12);
    const cy = ((p0y + sy) >> 1) + ((dxs * BOW[j]) >> 12);
    const ampA = (200 * g) >> 8, ampB = (215 * g) >> 8;
    let lx = p0x, ly = p0y;
    for (let k = 1; k <= 2; k++) {
      const w0 = (2 - k) * (2 - k), w1 = 2 * k * (2 - k), w2 = k * k;
      const nx = (w0 * p0x + w1 * cx + w2 * sx) >> 2;
      const ny = (w0 * p0y + w1 * cy + w2 * sy) >> 2;
      seg(st, 2, 0, lx, ly, nx, ny, 6, 4, ampA);
      lx = nx;
      ly = ny;
    }
    const tx = sx - cx, ty = sy - cy;
    let tl = isq(tx * tx + ty * ty);
    if (tl < 1) tl = 1;
    const bx = sx - (((tx * 64) / tl) | 0), by = sy - (((ty * 64) / tl) | 0);
    const rb = BUL[j];
    disc(st, 2, 2, bx, by, rb, 0, ampB);
    seg(st, 2, 2, bx, by, sx, sy, (rb * 3) >> 2, 3, ampB);
  }
  // the hub
  circ(st, 2, 4, PX, PY, 36, 8, 0, 255);
  disc(st, 2, 4, PX, PY, 12, 0, 255);
  // the Sun, on the ecliptic
  {
    const a = (st.sn >>> 16) + th;
    const sxp = ccx + ((rre * cosq(a)) >> 14), syp = ccy - ((rre * sinq(a)) >> 14);
    disc(st, 2, 3, sxp, syp, 44, 2, 90);
    disc(st, 2, 3, sxp, syp, 30, 0, 255);
  }

  // ---- the panes' colours: one packed word a cell ----------------------------
  for (let c = 0; c < NCELL; c++) {
    let v = 128 + (((SIN[st.pa[c] >>> 20] + SIN[st.pb[c] >>> 20]) * PAMP) >> 15);
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    if (c >= NB * NSEC) v = (v * 150) >> 8;
    const th2 = (SIN[st.pc[c] >>> 20] + 16384) >> 1;
    const ia = (PTA[c] * 256 + v) * 3, ib = (PTB[c] * 256 + v) * 3;
    const r = RAMP[ia] + (((RAMP[ib] - RAMP[ia]) * th2) >> 14);
    const g = RAMP[ia + 1] + (((RAMP[ib + 1] - RAMP[ia + 1]) * th2) >> 14);
    const b = RAMP[ia + 2] + (((RAMP[ib + 2] - RAMP[ia + 2]) * th2) >> 14);
    PCK[c] = (r << 16) | (g << 8) | b;
  }
  // bearing sectors: the pencil of circles through zenith and nadir cuts the sky where k = d cot(A)
  const t1 = (dzn * 7094) >> 12, t2 = (dzn * 2365) >> 12;

  // ---- compose: two LEDs a step, x and 63 - x, which share a band and a sector ----
  const rl2 = (rcap + 12) * (rcap + 12);
  for (let x = 0; x < 32; x++) {
    const d = x * 8 + 4 - PX;
    HX2[x] = d * d;
    const ad = d < 0 ? -d : d;
    CS1[x] = 2 * ad * t1;
    CS2[x] = 2 * ad * t2;
  }
  const LIMBP = (LIMB[0] << 16) | (LIMB[1] << 8) | LIMB[2];
  const px = (x, y, col) => {
    const i = y * W + x;
    const p = PL[i], sh = SH[i], a = RT[i];
    if (p | sh | a) {
      if (p) col = mix(col, BRASSP, p);
      if (sh) col = shade(col, 256 - ((sh * 3) >> 3));
      if (a) col = mix(col, RCOLP[RC[i]], a);
    }
    display.setPixel(x, y, col >> 16, (col >> 8) & 255, col & 255);
  };
  for (let y = 0; y < H; y++) {
    const dp = y * 8 + 4 - PY;
    const lq = rl2 - dp * dp;
    const bz = y * 8 + 4 - zyq, bn = y * 8 + 4 - nyq;
    const rzn = bz * bn;
    for (let j = 0; j <= nal; j++) {
      const dyj = y * 8 + 4 - ACY[j];
      QB[j] = ACR[j] * ACR[j] - dyj * dyj;
    }
    let bj = -1;
    for (let x = 0; x < 32; x++) {
      const h2 = HX2[x];
      let cl, cr;
      if (h2 > lq) {
        cl = cr = LIMBP;
      } else {
        while (bj < nal && h2 < QB[bj + 1]) bj++;
        const num = h2 + rzn;
        const c1 = CS1[x], c2 = CS2[x];
        const k = (num < c1 ? 1 : 0) + (num < c2 ? 1 : 0) + (num < 0 ? 1 : 0) + (num < -c2 ? 1 : 0) + (num < -c1 ? 1 : 0);
        const base = (bj >= 0 ? bj : NB) * NSEC;
        cr = PCK[base + k];
        cl = PCK[base + 11 - k];
      }
      px(x, y, cl);
      px(63 - x, y, cr);
    }
  }
}
