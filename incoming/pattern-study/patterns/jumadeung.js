// ===== Patternflow pattern =====
// Title:   Jumadeung
// Family:  jumadeung
// Idea:    A candle's own heat turns a vane on the axle of a paper lantern, and the rings of cut paper hung from that axle carry their figures round between the flame and the paper shade, so their shadows run round the lantern, the rings nearest the flame thrown large and soft and the ones nearest the paper small and sharp, all of them faster when the flame stands tall and stalling when it gutters.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the jumadeung, the Korean revolving lantern whose candle drives a paper vane; a shadow's size and blur from the ratio of the shade's and the ring's radii; original, pattern round 634
// Round:   634
// ===============================
// @matrix 64x128
// @knobs Fretwork=-1..1, Rings=0..4, Wick=-1..1, Stand=-1..1
//
// Knob 1: Fretwork. How the paper figures are cut. At -1 they are solid and a little fuller, so
// their shadows are whole dark masses. At 0 they are plain cut paper. Above it holes are pricked in
// each figure a world unit in from its outline, and they open as the knob turns until at 1 every
// broad figure is lace inside a solid rim and throws a net of light, while the birds and the pine
// trunks, too thin to hold a hole, stay whole.
// Knob 2: Rings. How many rings of figures hang from the axle: the mountain ring alone at 0, the
// moon ring and the pine ring joining at 1 and 2, then clouds at 3 and a skein of birds at 4. Each
// ring hangs at its own distance from the flame and its gears turn it at its own pace, some
// against the others.
// Knob 3: Wick. How long the wick is trimmed. At -1 the flame is a small bead: the shade is dim, the
// shadows are crisp and the vane turns slowly, all but stopping when a draught catches the flame.
// At 1 the flame is tall and restless: the shade is bright, the shadows soften, the rings run fast
// and draughts catch it more often.
// Knob 4: Stand. How high the candle stands inside the lantern. At -1 it sits on the floor of the
// lantern and every shadow is thrown up and stretched, so the moons swell over the top of the
// shade. At 1 it stands on a tall spike near the middle and the shadows are thrown down, the
// mountains slide off the foot of the shade and the moons hang low and huge.
//
// The panel is the lantern seen from the side in a dark room, hung from its cord. Its shade is a
// cylinder of mulberry paper on eight bamboo ribs. A candle stands on the axle inside; its heat
// turns a paper vane at the top and the vane turns the axle and, through small gears, the rings of
// cut paper hung round it. Every point of the shade sees the flame past one point of each ring at
// the same bearing, nearer the flame's height by the ratio of the ring's radius to the shade's, so
// a ring's shadow is that ring's figures magnified by the shade's radius over the ring's and
// blurred by the flame's size times what is left of the way. The far half of the shade shows
// faintly through the near half, its shadows running the other way. The candle burns down over
// about nine minutes and the shadows climb as the flame sinks with it; when it is spent the flame
// gutters and goes out, the rings coast to a stop in the dark, and a new candle is lit. Draughts
// now and then lean the flame, and the lantern twists slowly back and forth on its cord.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const PRE = 180; // ticks run before the panel opens
const R = 28; // shade radius, LEDs
const CXH = 63; // shade axis, half-LEDs from the left
const TOP = 10, BOT = 118; // shade rows TOP..BOT-1
const PADV = 6; // texture rows of empty paper above and below each ring's band

// rings, in the order Rings adds them: mountains, moons, pines, clouds, birds
const RR = [3523, 1802, 2867, 2376, 3195]; // radius over the shade's, Q12
const NU = [151, 77, 123, 102, 137]; // texels round the ring, one a world unit
const Y0 = [84, 54, 62, 48, 26]; // top of the band, world rows
const NV = [28, 32, 34, 24, 34]; // band height
const GEAR = [4096, -2531, 3412, 5210, -4657]; // turns of the ring per turn of the vane, Q12
const NR = 5;
const NVP = NV.map((v) => v + 2 * PADV);
const TOFF = [];
{
  let o = 0;
  for (let i = 0; i < NR; i++) {
    TOFF.push(o);
    o += NU[i] * NVP[i];
  }
  TOFF.push(o);
}
const TEXN = TOFF[NR];
const ROFF = [0]; // each ring's first texture row among all the rings' rows
for (let i = 0; i < NR; i++) ROFF.push(ROFF[i] + NVP[i]);
let MASKN = 0, ACCN = 0; // the largest ring's mask at two cells a world unit, and its texels
for (let i = 0; i < NR; i++) {
  MASKN = Math.max(MASKN, 4 * NU[i] * NVP[i]);
  ACCN = Math.max(ACCN, NU[i] * NVP[i]);
}

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + tdiv(n, x)) >> 1;
  }
  return x;
}

// the bearing of each column on the shade, 65536 to the turn, 0 facing the viewer,
// found in the sine table so both twins agree to the step
const AZF = new Int32Array(W), LC = new Int32Array(W);
let XL = W, XR = 0; // the columns the shade covers
for (let x = 0; x < W; x++) {
  const dxh = 2 * x + 1 - 64 - (CXH - 63); // half-LEDs from the axis
  const lim = 2 * R;
  if (iabs(dxh) >= lim + 1) continue;
  if (x < XL) XL = x;
  XR = x + 1;
  const sv = tdiv(Math.max(-lim, Math.min(lim, dxh)) * 16384, lim);
  let lo = -1024, hi = 1024;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sn(m) <= sv) lo = m;
    else hi = m;
  }
  const a = lo;
  const s0 = sn(a), s1 = sn(a + 1);
  const fr = s1 > s0 ? tdiv((sv - s0) * 16, s1 - s0) : 0;
  AZF[x] = (a * 16 + (fr > 15 ? 15 : fr < 0 ? 0 : fr)) & 65535;
  LC[x] = 204 + ((cs(a) >> 6) * 52 >> 8); // the paper looks a little darker towards the limbs
}
// each column's texel on each ring, Q8, near side and far side
const TUF = new Int32Array(NR * W), TUB = new Int32Array(NR * W);
for (let i = 0; i < NR; i++)
  for (let x = 0; x < W; x++) {
    TUF[i * W + x] = Math.imul(AZF[x], NU[i]) >> 8;
    TUB[i * W + x] = Math.imul((32768 - AZF[x]) & 65535, NU[i]) >> 8;
  }

// how far each point is from the nearest hole's centre, Q2 world units; the holes sit
// in staggered rows 4 texels apart, so one tile of 4 by 8 texels holds the pattern
const HP = 4;
const HD = new Int32Array(HP * 8 * HP * 16);
for (let j = 0; j < HP * 16; j++)
  for (let i = 0; i < HP * 8; i++) {
    let best = 1 << 30;
    const C = [
      [HP * 4, HP * 4], [HP * 4, HP * 20], [0, HP * 12], [HP * 8, HP * 12], [0, -HP * 4], [HP * 8, -HP * 4],
    ];
    for (const c of C) {
      const dx = 2 * i + 1 - 2 * c[0], dy = 2 * j + 1 - 2 * c[1]; // sixteenths
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    HD[j * HP * 8 + i] = isqrt(best) >> 2;
  }

// the warm paper, by light 0..1023
const PAL = new Uint8Array(1024 * 3);
// the wall's light by how far past the shade's edge, Q16
const RQ = new Int32Array(64);
for (let e = 0; e < 64; e++) RQ[e] = tdiv(40 << 16, 40 + e * e);
{
  const K = [
    [0, 0, 0, 0],
    [60, 15, 8, 4],
    [170, 56, 30, 14],
    [340, 124, 80, 44],
    [560, 196, 142, 88],
    [780, 238, 196, 138],
    [1023, 255, 236, 200],
  ];
  for (let v = 0; v < 1024; v++) {
    let k = 0;
    while (k < K.length - 2 && v > K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1], f = tdiv((v - a[0]) * 256, b[0] - a[0]);
    for (let c = 0; c < 3; c++) PAL[v * 3 + c] = a[c + 1] + ((Math.imul(b[c + 1] - a[c + 1], f)) >> 8);
  }
}

// ---- the cut paper: each ring's figures as a signed distance, Q2 world units, inside negative

// a point (q, p) in quarter units, against figure motif m; true where there is paper
function paper(m, q, p) {
  const nu = NU[m], nv = NV[m];
  if (p < 0 || p >= nv * 4) return false;
  if (m === 0) {
    // a range of mountains on a strip of ground: one tall peak and lower ones round it
    const a = tdiv(q * 1024, nu);
    const r1 = 16384 - iabs(sn(a + 300)), r2 = 16384 - iabs(sn(a * 3 + 1900));
    const p1 = Math.imul(r1, r1) >> 14, p2 = Math.imul(r2, r2) >> 14;
    const hq = 30 + ((Math.imul(p1, 50) + Math.imul(p2, 22) + Math.imul(sn(a * 11 + 700), 5)) >> 14); // height, quarter units
    return p >= nv * 4 - hq;
  }
  if (m === 1) {
    // three moons: full, gibbous and a thin crescent
    const C = [
      [8, 12, 34, 0, 0, 0],
      [31, 20, 24, 24, 0, 37],
      [57, 15, 29, 13, -3, 27],
    ];
    for (const c of C) {
      let du = q - c[0] * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const dv = p - c[1] * 4;
      if (du * du + dv * dv > c[2] * c[2]) continue;
      if (c[5]) {
        const bu = du - c[3] * 4, bv = dv - c[4] * 4;
        if (bu * bu + bv * bv < c[5] * c[5]) continue;
      }
      return true;
    }
    return false;
  }
  if (m === 2) {
    // pines: a bent trunk and domed pads of needles held out from it
    const T = [
      [6, 25, 3], [24, 19, -2], [41, 28, 4], [60, 16, 1], [77, 23, -3], [95, 30, 2], [111, 18, -1],
    ];
    for (let t = 0; t < T.length; t++) {
      const [tu, th, lean] = T[t];
      let du = q - tu * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const up = nv * 4 - p; // quarter units above the ground
      if (up < 0 || up > th * 4 + 8) continue;
      const cx = tdiv(Math.imul(Math.imul(lean, up), up), th * 160); // the trunk bends as it rises
      if (iabs(du - cx) <= (up < th * 2 ? 3 : 2) && up <= th * 4 - 4) return true;
      // pads in tiers, wider towards the foot, alternating a little to each side; each is a low
      // dome with a flat underside
      for (let k = 0; k < 4; k++) {
        const hy = th * 4 - 6 - k * 10;
        if (hy < th + 12) break;
        const side = (k + t) & 1 ? 1 : -1;
        const px = tdiv(Math.imul(Math.imul(lean, hy), hy), th * 160) + (k === 0 ? 0 : side * (3 + k * 3));
        const a = 11 + k * 5, b = 8;
        const ex = du - px, ey = up - hy;
        if (ey < -2) continue;
        if (Math.imul(ex * ex, b * b) + Math.imul(ey * ey, a * a) <= a * a * b * b) return true;
      }
    }
    return false;
  }
  if (m === 3) {
    // three clouds apart from each other: puffs on a flat underside
    const C = [
      [12, 12, 3],
      [47, 18, 2],
      [79, 10, 3],
    ];
    for (let c = 0; c < C.length; c++) {
      const [cu, base, np] = C[c];
      let du = q - cu * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const dv = p - base * 4;
      if (dv > 0) continue;
      for (let k = 0; k < np; k++) {
        const ox = (k * 2 - (np - 1)) * 9 + ((c * 7 + k * 5) % 5) - 2;
        const rr = 10 + ((k * 3 + c) % 3) * 3 + (k === (np >> 1) ? 6 : 0);
        const oy = -rr + 6;
        const ex = du - ox, ey = dv - oy;
        if (ex * ex + ey * ey <= rr * rr) return true;
      }
    }
    return false;
  }
  // m === 4: a loose skein of birds, each wing rising to its elbow and drooping to the tip
  for (let b = 0; b < 7; b++) {
    const bu = (b * 19 + ((b * 37) % 7)) * 4 + 6, bv = (9 + ((b * 5) % 9) + iabs(b - 3) * 3) * 4;
    let du = q - bu;
    if (du > nu * 2) du -= nu * 4;
    if (du < -nu * 2) du += nu * 4;
    const sp = 18 + ((b * 3) % 4) * 3; // half span, quarter units
    const ad = iabs(du);
    if (ad > sp) continue;
    const el = tdiv(sp * 2, 5);
    const line = ad <= el ? bv - tdiv(ad * 9, 10) : bv - tdiv(el * 9, 10) + tdiv((ad - el) * 2, 5);
    const th = 5 - tdiv(ad * 4, sp);
    if (iabs(p - line) <= th) return true;
  }
  return false;
}

function buildRing(m, TEX, D, M, ACC) {
  const nu = NU[m], nvp = NVP[m];
  const mw = nu * 2, mh = nvp * 2;
  for (let cy = 0; cy < mh; cy++)
    for (let cx = 0; cx < mw; cx++) M[cy * mw + cx] = paper(m, 2 * cx + 1, 2 * cy + 1 - PADV * 4) ? 1 : 0;
  // chamfer 3-4 distance from each cell to the nearest cell of the other kind, wrapping round
  for (let pass = 0; pass < 2; pass++) {
    const want = pass; // 0: distance for cells off the paper, 1: for cells on it
    for (let k = 0; k < mw * mh; k++) D[k] = M[k] === want ? 250 : 0;
    for (let rep = 0; rep < 2; rep++) {
      for (let cy = 0; cy < mh; cy++)
        for (let cx = 0; cx < mw; cx++) {
          const k = cy * mw + cx;
          let d = D[k];
          if (d === 0) continue;
          const xl = cx === 0 ? mw - 1 : cx - 1, xr = cx === mw - 1 ? 0 : cx + 1;
          let e = D[cy * mw + xl] + 3;
          if (e < d) d = e;
          if (cy > 0) {
            const o = (cy - 1) * mw;
            e = D[o + cx] + 3;
            if (e < d) d = e;
            e = D[o + xl] + 4;
            if (e < d) d = e;
            e = D[o + xr] + 4;
            if (e < d) d = e;
          }
          D[k] = d;
        }
      for (let cy = mh - 1; cy >= 0; cy--)
        for (let cx = mw - 1; cx >= 0; cx--) {
          const k = cy * mw + cx;
          let d = D[k];
          if (d === 0) continue;
          const xl = cx === 0 ? mw - 1 : cx - 1, xr = cx === mw - 1 ? 0 : cx + 1;
          let e = D[cy * mw + xr] + 3;
          if (e < d) d = e;
          if (cy < mh - 1) {
            const o = (cy + 1) * mw;
            e = D[o + cx] + 3;
            if (e < d) d = e;
            e = D[o + xl] + 4;
            if (e < d) d = e;
            e = D[o + xr] + 4;
            if (e < d) d = e;
          }
          D[k] = d;
        }
    }
    // keep the half of the signed distance this pass found, in half chamfer steps
    for (let tv = 0; tv < nvp; tv++)
      for (let tu = 0; tu < nu; tu++) {
        let sum = 0;
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const kk = (2 * tv + j) * mw + 2 * tu + i;
            if (M[kk] === want) sum += want ? -(2 * D[kk] - 3) : 2 * D[kk] - 3;
          }
        const o = tv * nu + tu;
        if (pass === 0) ACC[o] = sum;
        else ACC[o] += sum;
      }
  }
  // to Q2 world units: a chamfer step of 3 is half a world unit
  for (let k = 0; k < nu * nvp; k++) {
    const s = ACC[k];
    const v = tdiv(s + (s >= 0 ? 6 : -6), 12);
    TEX[TOFF[m] + k] = v > 127 ? 127 : v < -127 ? -127 : v;
  }
}

// the least and the most of the four texels each sample reads, and the least along each row,
// so a frame can pass over paper too far from a figure to shade and paper deep inside one
function bounds(m, TEX, MN, MX, RMIN) {
  const nu = NU[m], nvp = NVP[m], T = TOFF[m];
  for (let tv = 0; tv < nvp; tv++) {
    let rm = 127;
    const v1 = tv + 1 < nvp ? tv + 1 : tv;
    for (let tu = 0; tu < nu; tu++) {
      const u1 = tu + 1 === nu ? 0 : tu + 1;
      const a = TEX[T + tv * nu + tu], b = TEX[T + tv * nu + u1], c = TEX[T + v1 * nu + tu], d = TEX[T + v1 * nu + u1];
      let lo = a, hi = a;
      if (b < lo) lo = b;
      if (c < lo) lo = c;
      if (d < lo) lo = d;
      if (b > hi) hi = b;
      if (c > hi) hi = c;
      if (d > hi) hi = d;
      MN[T + tv * nu + tu] = lo;
      MX[T + tv * nu + tu] = hi;
      if (lo < rm) rm = lo;
    }
    RMIN[ROFF[m] + tv] = rm;
  }
}

function newState() {
  return {
    TEX: new Int8Array(TEXN),
    MN: new Int8Array(TEXN),
    MX: new Int8Array(TEXN),
    RMIN: new Int8Array(ROFF[NR]),
    PH: new Int32Array(NR),
    RV: new Int32Array(NR * H),
    OFF: new Int32Array(NR * 2),
    KB: new Int32Array(NR * 2),
    LV: new Int32Array(H),
    RIB: new Int32Array(W),
    CX: new Int32Array(W),
    CI: new Int32Array(W),
    TF: new Int32Array(W),
    TBW: new Int32Array(W),
    IU: new Int32Array(NR * 2 * W),
    IU1: new Int32Array(NR * 2 * W),
    FU: new Int32Array(NR * 2 * W),
    HU: new Int32Array(NR * 2 * W),
    TB: new Int32Array(W),
    TH: new Int32Array(NR * 2),
    DT: new Int32Array(NR * 2),
    rs: 1,
    tk: 0,
    acc: 0,
    init: 0,
    heat: 0,
    om: 0,
    tw: 0,
    twv: 0,
    dl: 0,
    dlv: 0,
    rw: 0,
    fl: 256,
    cand: 0,
    mode: 0,
    mt: 0,
    gustT: 0,
    gust: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

const CANDLE = 24 << 16; // a new candle, world units Q16
const BURN = [30, 48, 78]; // Q16 world units a tick, by Wick
const HEAT = [118, 190, 250]; // the flame's heat by Wick
const GUST = [5400, 3600, 1900]; // mean ticks between draughts, by Wick
const STAND = [116, 100, 64]; // where the candle stands, world rows

function tick(s) {
  const k3 = s.k3;
  // the candle
  let hT = at3(HEAT, k3);
  if (s.mode === 0) {
    s.cand -= at3(BURN, k3);
    if (s.cand <= 0) {
      s.cand = 0;
      s.mode = 1;
      s.mt = 200;
    }
  } else if (s.mode === 1) {
    // guttering: the flame drowns in its own wax
    hT = (hT * (s.mt + 40)) >> 8;
    if (--s.mt <= 0) {
      s.mode = 2;
      s.mt = 170;
    }
  } else if (s.mode === 2) {
    hT = 0;
    if (--s.mt <= 0) {
      s.mode = 3;
      s.mt = 150;
      s.cand = CANDLE;
    }
  } else {
    // lit again: a match flares, then the flame climbs the new wick
    const u = 150 - s.mt;
    hT = u < 24 ? 170 : (hT * (u > 120 ? 256 : 60 + ((u - 24) * 2))) >> 8;
    if (--s.mt <= 0) s.mode = 0;
  }
  // draughts
  if (--s.gustT <= 0) {
    const g = at3(GUST, k3);
    s.gustT = (g >> 1) + rndi(s, g);
    const side = rnd(s) & 1 ? 1 : -1;
    s.dlv += side * (300 + rndi(s, 400));
    s.gust = 256;
  }
  if (s.gust > 0) {
    hT = (hT * (256 - (s.gust >> 2))) >> 8;
    s.gust -= 3;
  }
  s.heat += (hT - s.heat) >> 4;
  // the flame's flicker: three tones and a wander
  const amp = 6 + ((k3 + 256) >> 5) + (s.mode === 1 ? 24 : 0) + (s.gust >> 4);
  s.rw += rndi(s, 17) - 8 - (s.rw >> 4);
  const f = (Math.imul(sn(Math.imul(s.tk, 362)), 10) + Math.imul(sn(Math.imul(s.tk, 593)), 7) + Math.imul(sn(Math.imul(s.tk, 877)), 5)) >> 14;
  s.fl = 256 + ((Math.imul(f + (s.rw >> 2), amp)) >> 4);
  // the flame sways and leans, Q8 world units
  s.dlv += rndi(s, 9) - 4 - (s.dl >> 7);
  s.dlv -= s.dlv >> 4;
  s.dl += s.dlv >> 2;
  // the vane: it turns once the heat beats the axle's friction
  const omT = s.heat > 70 ? (s.heat - 70) * 46 : 0;
  s.om += (omT - s.om) >> 7;
  for (let i = 0; i < NR; i++) s.PH[i] = (s.PH[i] + (Math.imul(s.om, GEAR[i]) >> 12)) & 0xffffff;
  // the lantern twists on its cord
  s.twv += -(s.tw >> 17) - (s.twv >> 11) + Math.imul(rndi(s, 33) - 16, 8);
  s.tw += s.twv;
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    const D = new Uint8Array(MASKN), M = new Uint8Array(MASKN), ACC = new Int32Array(ACCN);
    for (let m = 0; m < NR; m++) buildRing(m, s.TEX, D, M, ACC);
    for (let m = 0; m < NR; m++) bounds(m, s.TEX, s.MN, s.MX, s.RMIN);
    s.cand = (CANDLE >> 8) * (90 + rndi(s, 140));
    for (let i = 0; i < NR; i++) s.PH[i] = rnd(s) & 0xffffff;
    s.tw = (rndi(s, 2001) - 1000) << 10;
    s.gustT = 600 + rndi(s, 1800);
    s.heat = at3(HEAT, s.k3);
    s.om = s.heat > 70 ? (s.heat - 70) * 46 : 0;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

export function draw(display, params) {
  const s = params.st;
  const TEX = s.TEX, MN = s.MN, MX = s.MX, RMIN = s.RMIN, RV = s.RV, OFF = s.OFF, KB = s.KB, LV = s.LV;
  const RIB = s.RIB, CX = s.CX, CI = s.CI, TF = s.TF, TB = s.TB, TH = s.TH, DT = s.DT;
  const IU = s.IU, IU1 = s.IU1, FU = s.FU, HU = s.HU, TBW = s.TBW;
  const nr = 1 + ((s.k2 + 128) >> 8);
  const nrr = nr > NR ? NR : nr;
  // the flame
  const yc = ((at3(STAND, s.k4) - 2) << 8) - (s.cand >> 8) - ((s.fl - 256) >> 2); // Q8 world rows
  const B = (s.heat * s.fl) >> 8; // the flame's light
  const sz = 70 + ((Math.imul(s.heat, 52 + ((s.k3 + 256) >> 2))) >> 8); // the flame's size, Q8 world
  const dl = s.dl;
  // the twist and each ring's bearing
  const tw = (s.tw >> 8) & 65535;
  // the holes: Fretwork above the middle opens them, below it fattens the figures
  const k1 = s.k1;
  const hr = k1 > 0 ? tdiv(k1 * 7, 256) : 0; // hole radius, Q2 world
  const fat = k1 < 0 ? tdiv(-k1 * 6, 256) : 0;
  for (let i = 0; i < nrr; i++) {
    const nuq = NU[i] << 8;
    const ph = ((s.PH[i] >> 8) + tw) & 65535;
    const base = Math.imul(ph, NU[i]) >> 8;
    const lat = Math.imul(dl, 4096 - RR[i]) >> 12;
    let of = (base + lat) % nuq;
    if (of < 0) of += nuq;
    let ob = (base - lat) % nuq;
    if (ob < 0) ob += nuq;
    OFF[i * 2] = of;
    OFF[i * 2 + 1] = ob;
    // the texel each column sees on this ring this frame, near side and far side
    for (let side = 0; side < 2; side++) {
      const TU = side ? TUB : TUF, off = side ? ob : of, o = (i * 2 + side) * W;
      for (let x = XL; x < XR; x++) {
        let tu = TU[i * W + x] + off;
        if (tu >= nuq) tu -= nuq;
        const iu = tu >> 8;
        IU[o + x] = iu;
        IU1[o + x] = iu + 1 === NU[i] ? 0 : iu + 1;
        FU[o + x] = tu & 255;
        HU[o + x] = (tu & ((HP << 8) - 1)) >> 5;
      }
    }
    // the penumbra: the flame's size times what is left of the way to the shade, and the paper's own blur
    const bl = 3 + ((Math.imul(sz, 4096 - RR[i]) >> 12) >> 5);
    for (let side = 0; side < 2; side++) {
      const kb = tdiv(128 << 8, bl + side * 7);
      KB[i * 2 + side] = kb;
      // paper this far outside a figure throws no shadow, and this far inside one throws all of it
      const t = tdiv(32768 + kb - 1, kb);
      TH[i * 2 + side] = (t > 40 ? 40 : t) + fat;
      DT[i * 2 + side] = hr ? -1000 : fat - tdiv(32513 + kb - 1, kb);
    }
    // the row of the band each row of the shade sees, Q8 texels
    const y0 = (Y0[i] - PADV) << 8;
    for (let y = 0; y < H; y++) {
      const d = (y << 8) + 128 - yc;
      RV[i * H + y] = yc + (Math.imul(d >> 4, RR[i]) >> 8) - y0;
    }
  }
  // light along the shade, falling away from the flame's height
  for (let y = 0; y < H; y++) {
    const d = ((y << 8) + 128 - yc) >> 4; // Q4 world rows; the light halves 52 rows away
    LV[y] = tdiv(Math.imul(B, 692224), 692224 + Math.imul(d, d));
  }
  // the ribs, eight bamboo strips inside the paper
  for (let x = 0; x < W; x++) RIB[x] = 256;
  for (let k = 0; k < 8; k++) {
    const a = (((k << 13) + tw) & 65535) >> 4;
    if (cs(a) <= 0) continue;
    const xr = CXH + ((Math.imul(sn(a), 2 * R)) >> 14);
    for (let x = 0; x < W; x++) {
      const d = iabs(2 * x + 1 - xr);
      if (d < 3) {
        const v = 256 - tdiv((3 - d) * 110, 3);
        if (v < RIB[x]) RIB[x] = v;
      }
    }
  }
  // each column's paper: darker towards the limbs and at a rib, and where its grain is
  const tw9 = tw >> 9;
  for (let x = XL; x < XR; x++) {
    CX[x] = (LC[x] * RIB[x]) >> 8;
    CI[x] = (((AZF[x] >> 9) + tw9) & 127) * 131;
  }
  for (let y = 0; y < H; y++) {
    if (y < TOP || y >= BOT) {
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0;
        const ax = iabs(2 * x + 1 - CXH);
        if ((y >= TOP - 4 && y < TOP) || (y >= BOT && y < BOT + 4)) {
          if (ax <= 2 * R + 2) {
            // the lacquered rims, lit at the lip that faces the paper
            const lip = y === TOP - 1 || y === BOT ? 1 : 0;
            const l = (Math.imul(LV[y === TOP - 1 || y < TOP ? TOP : BOT - 1], lip ? 60 : 14)) >> 8;
            r = 20 + l;
            g = 10 + (l >> 1);
            b = 6 + (l >> 3);
          }
        } else if (y < TOP - 4 && ax <= 1) {
          r = 22;
          g = 14;
          b = 8;
        } else {
          // the room: a little light on the wall behind
          const ex = ax > 2 * R ? (ax - 2 * R) >> 1 : 0;
          const yy = y < TOP ? TOP : BOT - 1;
          const h = (Math.imul(LV[yy], RQ[ex]) >> 16) >> (y < TOP - 4 || y >= BOT + 4 ? 2 : 1);
          r = (h * 90) >> 8;
          g = (h * 34) >> 8;
          b = (h * 10) >> 8;
        }
        display.setPixel(x, y, r, g, b);
      }
      continue;
    }
    const lvy = LV[y];
    // the wall either side of the shade
    for (let x = 0; x < W; x++) {
      if (x === XL) x = XR;
      if (x >= W) break;
      const ex = (iabs(2 * x + 1 - CXH) - 2 * R) >> 1;
      const h = (Math.imul(lvy, RQ[ex]) >> 16) >> 1;
      display.setPixel(x, y, (h * 90) >> 8, (h * 34) >> 8, (h * 10) >> 8);
    }
    // the shadows, ring by ring: the near side in every column of every row, the far side, which
    // the paper blurs, in every other column of every other row
    const odd = y & 1;
    for (let x = XL; x < XR; x++) TF[x] = 256;
    if (!odd) for (let x = XL; x < XR; x++) TB[x] = 256;
    for (let i = 0; i < nrr; i++) {
      const tv = RV[i * H + y];
      if (tv < 0 || tv >= (NVP[i] - 1) << 8) continue;
      const iv = tv >> 8, fv = tv & 255;
      const thf = TH[i * 2], thb = TH[i * 2 + 1];
      if (RMIN[ROFF[i] + iv] >= (odd || thf > thb ? thf : thb)) continue;
      const nu = NU[i];
      const r0 = TOFF[i] + iv * nu, r1 = r0 + nu;
      const hrow = ((tv & ((HP << 9) - 1)) >> 5) * HP * 8;
      for (let side = 0; side < (odd ? 1 : 2); side++) {
        const T = side ? TB : TF;
        const o = (i * 2 + side) * W, kb = KB[i * 2 + side];
        const th = TH[i * 2 + side], dt = DT[i * 2 + side];
        for (let x = XL; x < XR; x += 1 + side) {
          const iu = IU[o + x];
          if (MN[r0 + iu] >= th) continue;
          if (MX[r0 + iu] <= dt) {
            T[x] = (T[x] * 24) >> 8;
            continue;
          }
          const fu = FU[o + x], iu1 = IU1[o + x];
          const a0 = TEX[r0 + iu], a1 = TEX[r0 + iu1], b0 = TEX[r1 + iu], b1 = TEX[r1 + iu1];
          const ta = a0 + ((Math.imul(a1 - a0, fu)) >> 8), tb = b0 + ((Math.imul(b1 - b0, fu)) >> 8);
          let sd = ta + ((Math.imul(tb - ta, fv)) >> 8) - fat;
          if (hr > sd) {
            // a hole, kept a world unit back from the figure's outline so the cut leaves a rim
            let hd = hr - HD[hrow + HU[o + x]];
            if (hd > -sd - 4) hd = -sd - 4;
            if (hd > sd) sd = hd;
          }
          let al = 128 - ((Math.imul(sd, kb)) >> 8);
          if (al <= 0) continue;
          if (al > 256) al = 256;
          T[x] = (T[x] * (256 - ((al * 232) >> 8))) >> 8;
        }
      }
    }
    if (!odd)
      for (let x = XL; x < XR; x += 2) {
        const w = TB[x] * 56 + (22 << 8);
        TBW[x] = w;
        TBW[x + 1] = w;
      }
    // the paper, lit through what is left
    const rb = (y >> 1) * 977, l9 = lvy * 9;
    for (let x = XL; x < XR; x++) {
      const tr = (TF[x] * 200 + TBW[x]) >> 8;
      const pn = 238 + ((Math.imul(CI[x] + rb, 2654435761) >>> 24) & 31);
      let v = ((l9 * CX[x]) >> 8) * tr >> 8;
      v = (v * pn) >> 9;
      if (v > 1023) v = 1023;
      const o = v * 3;
      display.setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
    }
  }
}
