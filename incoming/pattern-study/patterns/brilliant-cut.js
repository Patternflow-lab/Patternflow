// ===== Patternflow pattern =====
// Title:   Brilliant Cut
// Family:  brilliantcut
// Idea:    Two round brilliant-cut diamonds seen from straight above, one over the other, rock slowly under a ring of lamps while every facet sends light back along its own path through the pavilion, so facets flash white and in spectral fire, go dark under the viewer's head or where the light leaks out of the bottom, and the bright and dark sectors of the table open and close as the pavilion angle changes.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the round brilliant cut and the light-return pictures gemmologists make of it (Tolkowsky, 1919, the critical angle of 24.4 degrees in diamond, index 2.42 with a hair of dispersion between red, green and blue; from memory); the two-bounce facet model and the drawing original, pattern round 353
// Round:   353
// ===============================
// @matrix 64x128
// @knobs Pavilion=-1..1, Table=0..4, Lamps=-3..4, Rock=0..1
//
// Knob 1: Pavilion. The angle of the pavilion facets under the stone: 38.8 degrees at -1, 41 at 0, the opening, and 43.2 at 1 in the upper stone, and always 1.5 degrees shallower in the lower one. Near 41 the table shows bright and dark sectors in turn, the arrows of the cut. Too shallow and the light cannot get out of the table again, so the middle goes dark with only its sector lines showing; too deep and it comes straight back up into the viewer's head, and the middle goes dark in the other way while the crown loses most of its light.
// Knob 2: Table. The width of the table octagon, 45 percent of the girdle diameter at 0, 57.5 at 2, the opening, and 70 at 4. As the table grows the 8 star facets shrink and the crown flattens from 41 degrees to 28, so the outlines of all 33 crown facets move and the light finds other paths.
// Knob 3: Lamps. How many lamps stand in the ring round the stone: 4 plus the value, so one at -3, four at 0, the opening, and eight at 4, each lamp fading in as the value passes it. One lamp lights one side of each stone and leaves the rest dark; eight give an even sparkle all round.
// Knob 4: Rock. How far each stone tilts as it rocks, a degree at 0, 7 at the opening 0.06 and 26 at 1. At 0 the stones hold still and only the lamps drift over them; a wide rock sweeps facets from dark to bright and back and spreads the coloured edges.
//
// The picture. Black ground and two stones in ice-blue white and deep blue-grey, the upper 62 LED across and the lower 52. Each shows a round brilliant from the top: the table (an octagon through which the 16 pavilion facets are seen as sectors, with a small culet in the middle), 8 star facets, 8 bezel kites and 16 upper girdle facets, with a seam of one LED between facets. A seam is dark on a lit facet and a pale steel line on a dark one, and on a facet that flashes in colour it takes that colour.
//
// The optics. For every facet a ray runs from the eye into the stone through it, with index 2.40 for red, 2.42 for green and 2.45 for blue, so the three colours leave by slightly different angles. The ray goes down to the pavilion facet under the facet it entered by, reflects, crosses to the pavilion facet opposite, reflects again and leaves through a crown facet that leans away from where the ray is heading (the table is flat, the others lean a third of the bezel angle). A reflection holds only past the critical angle, so a facet whose ray strikes a pavilion facet too steeply, or cannot leave the crown again, goes dark and blue-grey. The way a ray leaves is compared with each lamp (a wide soft lobe, a narrower one and a hot core of 3 degrees) and with the head, a cone round the vertical in which nothing shines. The colour a channel differs by from the mean of the three is doubled in the fill of the facet and made five times larger in its seam, which is what makes a flash look like fire.
//
// The clocks. Each stone has two tilt axes of two sines each (periods of 11.3, 17.8, 13.7 and 23.0 s in the upper stone, 16.3, 12.3, 21.8 and 30.9 s in the lower) and an amplitude that breathes over 73 or 91 s. The ring of lamps swings to and fro on periods of 47 and 28 s, and every lamp wanders in azimuth and elevation on a clock of its own (periods from 29 to 54 s), so the picture does not come back.
//
// The device twin, brilliant-cut.h, draws the same frames: the facet map is plain arithmetic, the clocks count microseconds as wrapping 32-bit integers, the 48 facets of each stone are traced in single-precision float once a frame, and the first 20 random draws set the clocks' starting phases.

const W = 64;
const H = 128;
const NP = 8192;
const NFAC = 49; // 16 table sectors, 8 stars, 8 kites, 16 upper girdle facets, the culet
const SPLIT = 70; // rows from here belong to the lower stone
const CXS = [32, 32];
const CYS = [34.5, 100];
const RS = [31, 26];
const DEG = Math.PI / 180;

// colours: the floor of a dark facet, what a leaking one adds, the tint of white, the lift of a seam on a dark facet
const FL = [16, 21, 38], LK = [10, 14, 26], TN = [0.9, 0.96, 1], SL = [48, 66, 104];

// sine in Q14, 1024 steps a turn, read with a linear step between entries
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
function sinQ(ph) {
  const i = ph >>> 22, f = (ph >>> 6) & 0xffff;
  const a = SIN[i], b = SIN[(i + 1) & 1023];
  return a + (((b - a) * f) >> 16);
}

// the three colours of light: red, green, blue
const NN = [2.40, 2.42, 2.45];
const IN = NN.map((n) => 1 / n);
const IN2 = NN.map((n) => 1 / (n * n));
const CC = NN.map((n) => Math.sqrt(1 - 1 / (n * n))); // cosine of the critical angle
const NSQ = NN.map((n) => n * n);

const T225 = Math.tan(Math.PI / 8);
const T1125 = Math.tan(Math.PI / 16);
const GX = Math.cos(Math.PI / 8);
const GY = Math.sin(Math.PI / 8);
const C45 = Math.SQRT1_2;

// facet tables: the azimuth of each facet's dip, the pavilion facet under it
const FAC = new Float64Array(NFAC);
const FAS = new Float64Array(NFAC);
const J1 = new Uint8Array(NFAC);
const KLS = new Uint8Array(NFAC); // 0 table, 1 star, 2 kite, 3 upper girdle
const PCO = new Float64Array(16);
const PSI = new Float64Array(16);
for (let j = 0; j < 16; j++) {
  PCO[j] = Math.cos((j * Math.PI) / 8);
  PSI[j] = Math.sin((j * Math.PI) / 8);
}
for (let f = 0; f < NFAC; f++) {
  let az = 0, j1 = 0, k = 0;
  if (f < 16) { az = f * 22.5; j1 = f; k = 0; }
  else if (f < 24) { az = (f - 16) * 45; j1 = (f - 16) * 2; k = 1; }
  else if (f < 32) { az = 22.5 + (f - 24) * 45; j1 = (f - 24) * 2 + 1; k = 2; }
  else if (f < 48) {
    const q = (f - 32) >> 1, side = (f - 32) & 1;
    az = q * 45 + (side ? 11.25 : -11.25);
    j1 = side ? q * 2 : (q * 2 + 15) & 15;
    k = 3;
  }
  FAC[f] = Math.cos(az * DEG);
  FAS[f] = Math.sin(az * DEG);
  J1[f] = j1;
  KLS[f] = k;
}

// lamps are filled in this order round the ring, in slots of 45 degrees
const SLOT = [0, 4, 2, 6, 1, 5, 3, 7];
// their elevation from the vertical, in 1/2^32 turns, and the rate of the clock each wanders on
const ELEV = [40, 55, 32, 62, 46, 36, 58, 49].map((d) => Math.round((d / 360) * 4294967296));
const LRATE = [107, 131, 89, 143, 79, 137, 97, 149];
// 20 clocks: 0-4 upper tilt (x1 x2 y1 y2 breath), 5-9 lower, 10-17 lamps, 18-19 the ring
const RATE = [379, 241, 313, 187, 59, 263, 349, 197, 139, 47, ...LRATE, 91, 151];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    ready: false,
    fid: new Uint8Array(NP).fill(255),
    sc: new Uint8Array(NP),
    tq: -1,
    nfx: new Float64Array(NFAC), nfy: new Float64Array(NFAC), nfz: new Float64Array(NFAC),
    pn: new Float64Array(48),
    clk: new Uint32Array(20),
    lx: new Float64Array(8), ly: new Float64Array(8), lz: new Float64Array(8), lw: new Float64Array(8),
    col: new Uint8Array(2 * NFAC * 3),
    scol: new Uint8Array(2 * NFAC * 3),
    bb: new Float64Array(NFAC * 3), lk: new Float64Array(NFAC), lkc: new Float64Array(NFAC * 3), qv: new Float64Array(12),
    xs: new Float64Array(4), xc: new Float64Array(4),
    pav: 0.2, nl: 4, amp: 0.1,
  };
  for (let i = 0; i < 20; i++) st.clk[i] = rnd32();
  return st;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// smoothstep from e0 to e0 + 1/inv, either way round (a negative inv falls)
function sstep(e0, inv, x) {
  const t = clamp((x - e0) * inv, 0, 1);
  return t * t * (3 - 2 * t);
}

function seg2(px, py, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, wx = px - ax, wy = py - ay;
  let t = (wx * ex + wy * ey) / (ex * ex + ey * ey);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = wx - t * ex, dy = wy - t * ey;
  return dx * dx + dy * dy;
}

// The facet map for a table of apothem aT (the table's half width in girdle radii): which facet each LED is on,
// the seam (how near the LED is to a facet edge) and how much of the LED the stone covers.
function buildMap(st, tq) {
  const aT = 0.45 + (0.25 * tq) / 64;
  const rP = aT + 0.47 * (1 - aT);
  const tT = aT * T225;
  const ac = 0.2 * aT, tc = ac * T225;
  const sT = (GX - rP) * tT - GY * (aT - rP);
  const sgn = sT > 0 ? 1 : -1;
  st.fid.fill(255);
  st.sc.fill(0);
  for (let s = 0; s < 2; s++) {
    const R = RS[s], ir = 1 / R, cx = CXS[s], cy = CYS[s];
    const rm = 1 + 0.6 * ir, rm2 = rm * rm;
    const y0 = Math.max(0, Math.floor(cy - R - 1)), y1 = Math.min(H - 1, Math.ceil(cy + R + 1));
    const x0 = Math.max(0, Math.floor(cx - R - 1)), x1 = Math.min(W - 1, Math.ceil(cx + R + 1));
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) * ir;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) * ir;
        const r2 = dx * dx + dy * dy;
        if (r2 > rm2) continue;
        let cov = (1 - r2) * 0.5 * R + 0.5;
        cov = cov < 0 ? 0 : cov > 1 ? 1 : cov;
        const c4 = Math.floor(cov * 15 + 0.5);
        if (c4 === 0) continue;
        // fold into the wedge between a star axis (v = 0) and a bezel axis (22.5 degrees)
        const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
        const m = ay < T225 * ax ? 0 : ay < ax ? 1 : ay < 2.414213562 * ax ? 2 : 3;
        const q = dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2;
        const sec = q === 0 ? m : q === 1 ? 7 - m : q === 2 ? 8 + m : 15 - m;
        const a = m >= 2 ? ay : ax, b = m >= 2 ? ax : ay;
        let u, v;
        if (m === 1 || m === 2) { u = (a + b) * C45; v = (a - b) * C45; }
        else { u = a; v = b; }
        const even = (sec & 1) === 0;
        let id;
        if (u < aT) {
          if (u < ac) id = 48;
          else {
            const near = v < T1125 * u;
            id = (near ? (even ? sec : sec + 1) : even ? sec + 1 : sec) & 15;
          }
        } else {
          const vl = u < rP ? (tT * (rP - u)) / (rP - aT) : -1;
          if (v <= vl) id = 16 + (even ? sec >> 1 : ((sec + 1) >> 1) & 7);
          else {
            const side = (GX - rP) * v - GY * (u - rP);
            if (side * sgn > 0) id = 24 + (even ? sec >> 1 : (sec - 1) >> 1);
            else id = even ? 32 + (sec >> 1) * 2 + 1 : 32 + ((((sec + 1) >> 1) & 7) * 2);
          }
        }
        // squared distance to the nearest facet edge
        let d2 = seg2(u, v, aT, 0, aT, tT);
        let e = seg2(u, v, aT, tT, rP, 0);
        if (e < d2) d2 = e;
        e = seg2(u, v, rP, 0, GX, GY);
        if (e < d2) d2 = e;
        e = seg2(u, v, rP, 0, 1.05, 0);
        if (e < d2) d2 = e;
        e = seg2(u, v, ac, ac * T1125, aT, aT * T1125);
        if (e < d2) d2 = e;
        e = seg2(u, v, ac, 0, ac, tc);
        if (e < d2) d2 = e;
        const w = 1 - (d2 * R * R) / 0.81;
        const s4 = w <= 0 ? 0 : Math.floor(15 * w * w + 0.5);
        const p = y * W + x;
        st.fid[p] = id;
        st.sc[p] = s4 | (c4 << 4);
      }
    }
  }
  // the normals of the crown facets: the bezel angle follows the table, the stars are flatter, the upper girdle steeper
  const ab = (41 - 52 * (aT - 0.45)) * DEG;
  const al = [0, 0.64 * ab, ab, 1.18 * ab];
  const sa = al.map(Math.sin), ca = al.map(Math.cos);
  for (let f = 0; f < NFAC; f++) {
    const k = KLS[f];
    st.nfx[f] = sa[k] * FAC[f];
    st.nfy[f] = sa[k] * FAS[f];
    st.nfz[f] = ca[k];
  }
  // the crown facet a ray leaves through leans away from where the ray is heading, at a third of the bezel angle
  for (let k = 1; k < 4; k++) {
    st.xs[k] = Math.sin(0.34 * ab);
    st.xc[k] = Math.cos(0.34 * ab);
  }
  st.tq = tq;
}

// Trace the 48 facets of one stone for a tilt (tx, ty) and a pavilion angle; the light comes out in st.bb (three channels
// a facet) and st.lk (how much of the light stays in the stone), the colours go to the stone's half of st.col and st.scol.
function trace(st, s, tx, ty, pav) {
  const vz = Math.sqrt(1 - tx * tx - ty * ty);
  // the pavilion facets, mains on the odd azimuths and halves a little steeper on the even ones
  const sm = Math.sin(pav), cm = Math.cos(pav), sh = Math.sin(pav + 0.9 * DEG), ch = Math.cos(pav + 0.9 * DEG);
  const pn = st.pn;
  for (let j = 0; j < 16; j++) {
    const sp = j & 1 ? sm : sh, cp = j & 1 ? cm : ch;
    pn[j * 3] = sp * PCO[j];
    pn[j * 3 + 1] = sp * PSI[j];
    pn[j * 3 + 2] = -cp;
  }
  const lx = st.lx, ly = st.ly, lz = st.lz, lw = st.lw;
  const o = s * NFAC * 3;
  const qv = st.qv;
  for (let f = 0; f < 48; f++) {
    const nx = st.nfx[f], ny = st.nfy[f], nz = st.nfz[f];
    const cosi = nx * tx + ny * ty + nz * vz;
    const ja = J1[f] * 3, jb = ((J1[f] + 8) & 15) * 3;
    const ax = pn[ja], ay = pn[ja + 1], az = pn[ja + 2];
    const bx = pn[jb], by = pn[jb + 1], bz = pn[jb + 2];
    // in through the facet, off the pavilion facet under it, off the one opposite
    for (let c = 0; c < 3; c++) {
      const k = 1 - (1 - cosi * cosi) * IN2[c];
      const g0 = cosi * IN[c] - Math.sqrt(k);
      const d1x = -tx * IN[c] + g0 * nx, d1y = -ty * IN[c] + g0 * ny, d1z = -vz * IN[c] + g0 * nz;
      const m1 = d1x * ax + d1y * ay + d1z * az;
      const rx = d1x - 2 * m1 * ax, ry = d1y - 2 * m1 * ay, rz = d1z - 2 * m1 * az;
      const m2 = rx * bx + ry * by + rz * bz;
      qv[c * 3] = rx - 2 * m2 * bx;
      qv[c * 3 + 1] = ry - 2 * m2 * by;
      qv[c * 3 + 2] = rz - 2 * m2 * bz;
      const cc = CC[c];
      qv[9 + c] = sstep(cc + 0.025, -20, m1) * sstep(0, 5, m1) * sstep(cc + 0.025, -20, m2) * sstep(0, 5, m2);
    }
    // it leaves through a crown facet that leans away from the way the ray is heading; the table is flat
    let ex = 0, ey = 0, ez = 1;
    const hl = Math.sqrt(qv[3] * qv[3] + qv[4] * qv[4]);
    if (KLS[f] !== 0 && hl >= 1e-6) {
      const se = st.xs[KLS[f]] / hl;
      ex = -qv[3] * se; ey = -qv[4] * se; ez = st.xc[KLS[f]];
    }
    for (let c = 0; c < 3; c++) {
      const qx = qv[c * 3], qy = qv[c * 3 + 1], qz = qv[c * 3 + 2];
      const m3 = qx * ex + qy * ey + qz * ez;
      const cc = CC[c];
      const out = sstep(cc - 0.02, 25, m3);
      let s3 = 1 - NSQ[c] * (1 - m3 * m3);
      s3 = s3 > 0 ? Math.sqrt(s3) : 0;
      const g = NN[c] * m3 - s3;
      const ox = NN[c] * qx - g * ex, oy = NN[c] * qy - g * ey, oz = NN[c] * qz - g * ez;
      let sum = 0;
      for (let l = 0; l < 8; l++) {
        if (lw[l] <= 0) continue;
        const cg = ox * lx[l] + oy * ly[l] + oz * lz[l];
        const q0 = 1 - (1 - cg) * 6.6667;
        let b = 0;
        if (q0 > 0) b += 0.24 * q0 * q0;
        const q1 = 1 - (1 - cg) * 33.67;
        if (q1 > 0) b += 0.75 * q1 * q1;
        const q2 = 1 - (1 - cg) * 625;
        if (q2 > 0) b += 1.2 * q2 * q2;
        sum += lw[l] * b;
      }
      const head = sstep(0.957, -16.6667, oz);
      const L = qv[9 + c] * out;
      st.bb[f * 3 + c] = L * head * sum;
      st.lkc[f * 3 + c] = L;
    }
    st.lk[f] = (st.lkc[f * 3] + st.lkc[f * 3 + 1] + st.lkc[f * 3 + 2]) / 3;
  }
  // the culet takes the mean of the sixteen sectors
  for (let c = 0; c < 3; c++) {
    let t = 0;
    for (let f = 0; f < 16; f++) t += st.bb[f * 3 + c];
    st.bb[48 * 3 + c] = t / 16;
  }
  let t = 0;
  for (let f = 0; f < 16; f++) t += st.lk[f];
  st.lk[48] = t / 16;
  // colours
  for (let f = 0; f < NFAC; f++) {
    const r = st.bb[f * 3], g = st.bb[f * 3 + 1], b = st.bb[f * 3 + 2];
    const mean = (r + g + b) / 3;
    const mn = Math.min(r, g, b);
    const dark = 1 - Math.min(1, mean * 1.4);
    // a flash that is one colour is lifted, so a red or a yellow facet is not brown
    const mx = Math.max(r, g, b);
    const gain = 1 + 2.2 * Math.min(1, 8 * (mx - mn)) * (1 - Math.min(1, mx));
    for (let c = 0; c < 3; c++) {
      const x = st.bb[f * 3 + c] * gain;
      const t = Math.min(1, (1.25 * x) / (x + 0.25));
      let v = FL[c] + LK[c] * (1 - st.lk[f]) + (255 - FL[c]) * t * TN[c] + 255 * 2 * (st.bb[f * 3 + c] - mean);
      st.col[o + f * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      const fire = Math.min(1, 5 * (st.bb[f * 3 + c] - mn));
      v = 0.3 * v * (1 - dark) + dark * dark * SL[c] + 255 * fire * 0.8;
      st.scol[o + f * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
}

export function setup(params) {
  params.st = newState();
  buildMap(params.st, 32);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (st.tq < 0) buildMap(st, 32);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = clamp(kv[0], -1, 1), k2 = clamp(kv[1], 0, 4), k3 = clamp(kv[2], -3, 4), k4 = clamp(kv[3], 0, 1);
  st.pav = (41 + 2.2 * k1) * DEG;
  const tq = Math.floor((k2 / 4) * 64 + 0.5);
  if (tq !== st.tq) buildMap(st, tq);
  st.nl = 4 + k3;
  st.amp = 0.02 + 0.44 * Math.sqrt(k4);

  const us = Math.round(dt * 1e6);
  const c = st.clk;
  for (let i = 0; i < 20; i++) c[i] = (c[i] + Math.imul(us, RATE[i])) >>> 0;

  // the lamps
  const ring = (Math.imul(sinQ(c[18]), 52000) + Math.imul(sinQ(c[19]), 31000)) >>> 0;
  for (let l = 0; l < 8; l++) {
    const azp = (ring + SLOT[l] * 0x20000000 + Math.imul(sinQ(c[10 + l]), 12000)) >>> 0;
    const elp = (ELEV[l] + Math.imul(sinQ(c[10 + l] * 5 + 0x2468ace0), 4369)) >>> 0;
    const se = sinQ(elp) / 16384, ce = sinQ(elp + 0x40000000) / 16384;
    st.lx[l] = se * (sinQ(azp + 0x40000000) / 16384);
    st.ly[l] = se * (sinQ(azp) / 16384);
    st.lz[l] = ce;
    st.lw[l] = clamp(st.nl - l, 0, 1);
  }

  // the two stones
  for (let s = 0; s < 2; s++) {
    const o = s * 5;
    const breath = 0.75 + (0.25 * sinQ(c[o + 4])) / 16384;
    const a = st.amp * breath;
    const tx = (a * (0.62 * sinQ(c[o]) + 0.38 * sinQ(c[o + 1]))) / 16384;
    const ty = (a * (0.6 * sinQ(c[o + 2]) + 0.4 * sinQ(c[o + 3]))) / 16384;
    trace(st, s, tx, ty, s ? st.pav - 1.5 * DEG : st.pav);
  }
  st.ready = true;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fid = st.fid, sc = st.sc, col = st.col, scol = st.scol;
  for (let y = 0; y < H; y++) {
    const base = y >= SPLIT ? NFAC * 3 : 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const f = fid[p];
      if (f === 255) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const k = base + f * 3;
      const s4 = sc[p] & 15, c4 = sc[p] >> 4;
      const t = 15 - s4;
      const r = (((col[k] * t + scol[k] * s4) * c4) / 225) | 0;
      const g = (((col[k + 1] * t + scol[k + 1] * s4) * c4) / 225) | 0;
      const b = (((col[k + 2] * t + scol[k + 2] * s4) * c4) / 225) | 0;
      display.setPixel(x, y, r, g, b);
    }
  }
}
