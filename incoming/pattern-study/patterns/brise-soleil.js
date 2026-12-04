// ===== Patternflow pattern =====
// Title:   Brise-Soleil
// Family:  louver
// Idea:    The whole panel is a sun-breaker screen seen square on, a row of tall metal fins in front of a cream limestone wall and its floor, each fin turning on its own upright axis so that the lit ones glint, the slanting ones narrow, the edge-on ones thin to a dark line and the turned-away ones go blue with shade, while the sun slides slowly round behind the viewer and the light that gets between the fins lands on the wall as bright slanted patches, the shadows of the fins sliding over the wall, down the floor and across each other.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: brise-soleil, the architectural sun-breaker of fins and blades in front of a glass wall (the French term, in use since the 1930s, year from memory); the shading, shadow projection and drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Screen=-1..1, Fins=1..4, Ripple=0..1, Depth=-1..1
//
// Knob 1: Screen. How the screen is woven, 1 to 3, opening at 1. At 1 it is one layer of upright fins. Turned up to 2, a layer of horizontal blades grows in front of the wall behind the fins until it is a grid and the light comes through as separate bright windows. From 2 to 3 both layers swing round 45 degrees into a pair of crossing diagonal slat sets, an egg-crate, and the windows become diamonds.
// Knob 2: Fins. How many fins stand across the panel, 1 to 4, opening at 2: 6 fins at 1, about 10 at the opening, 17 at 3 and 30 at 4, so the fins are 10 LED wide at one end and 2 at the other and the patches of light narrow with them. Between the stops the count is not rounded, the fins slide and slim as it moves.
// Knob 3: Ripple. 0 to 1, opening at 0. The angles of the fins to each other. At 0 every fin turns the same way together, the whole screen shutting and opening like a venetian blind. Above 0 a wave of turning runs across the screen, with one crest across the panel at 0.1 and three or four at 0.7. From 0.65 up each fin wobbles on its own beat as well, and at 1 the screen is a field of fins each turned its own way.
// Knob 4: Depth. -1 to 1, opening at about 0.06. How far the wall stands behind the screen: 2 LED at -1 and 30 at 1. Shallow, the shadows hug the fins, the floor is a thin strip and the edges are crisp. Deep, they slide far from the fin that casts them, the floor takes up a fifth of the panel, the edges blur to about three LED and the sun's height lets the roof's overhang darken the top of the wall.
//
// The picture. Weathering steel fins, rust-orange where the sun strikes them square, with a cream band of glint that slides across each curved fin as it turns, dark plum where they turn their backs on the sun, and a darker narrow side on each one to show its thickness. Behind them a limestone wall: amber where the sun gets through, steel blue where a fin keeps it off, the amber paler and whiter as the sun climbs. The wall's foot is a darker line and below it the floor, warmer and redder, where the light patches lean the way the sun does and sharpen towards the screen. The sun's bearing and height drift on clocks of 70 to 150 s, the fins' common turn on 38 and 60 s and the wave on 9 and 14 s, none a multiple of another, so the picture does not come back the same.
//
// How a frame is made. The screen is one or two sets of slats, and a set is a row of slats along one direction (across for the fins, down for the blades, both slanted at 3). Each slat has a turn angle. What the viewer sees is its projection, the width of its face plus the width of its thickness, and the face is shaded by the angle between its normal, bent a little across the chord, and the sun, with a tight highlight half way between the sun and the eye. What the wall sees is the slat's shadow: the slat's width along the sun's rays, laid at the slat's place and moved over the wall by the depth times the sun's slope, so a shadow is found by looking up the screen at the point the ray came through. For each frame both are written into tables along the slats' direction, the shadow as a signed distance to the nearest shadow edge, which the penumbra widens by the depth and, down the floor, by how far the floor point is from the screen. An LED then reads the tables once for the slat in front of it and once or twice for the light behind. The floor is drawn as the wall seen from above, the same rays reaching it a row at a time.
//
// The device twin, brise-soleil.h, draws the same frames: sines, tangents, arctangents and the highlight are tables built at load, every angle is a step of 1/1024 of a turn, the clocks count microseconds, and no LED costs a division or a library call.

const W = 64;
const H = 128;
const OFF = 64; // table cell k holds slat coordinate k - OFF
const NT = 288;
const MAXSD = 1300; // the shadow tables keep a signed distance, Q8 LED, no further than this
const KAP = 190; // how far a fin's normal bends across its chord, in steps
const TB = 5; // rows of the beam along the top of the screen

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
// tangent and secant in Q8, kept inside a bound where the cosine is small
const TANQ = new Int16Array(1024);
const SECQ = new Int16Array(1024);
// the angle in steps of a slope in Q8 from -2 to 2
const ATAN = new Int16Array(1024);
// the highlight: cos^30 in Q14
const SPEC = new Int16Array(1024);
for (let i = 0; i < 1024; i++) {
  const a = (i * 2 * Math.PI) / 1024;
  const c = Math.cos(a);
  SIN[i] = Math.round(Math.sin(a) * 16384);
  TANQ[i] = c > 0.1 ? Math.round((Math.sin(a) / c) * 256) : 2047;
  SECQ[i] = c > 0.1 ? Math.round(256 / c) : 2047;
  ATAN[i] = Math.round((Math.atan((i - 512) / 256) * 1024) / (2 * Math.PI));
  SPEC[i] = c > 0 ? Math.round(Math.pow(c, 30) * 16384) : 0;
}
// a sine bent so that it rests at -1 for most of a turn and only touches 1 for a moment: a screen that spends its time open and swings through shut
const FLAT = new Int16Array(1024);
for (let i = 0; i < 1024; i++) {
  const x = 1.6 * Math.sin((i * 2 * Math.PI) / 1024) - 0.9;
  FLAT[i] = Math.round(Math.sin((x < -1 ? -1 : x > 1 ? 1 : x) * (Math.PI / 2)) * 16384);
}
// the depth in Q8 LED by the knob, 2 at the bottom to 30 at the top, bent so the shallow half has room
const DTAB = new Uint16Array(257);
for (let i = 0; i <= 256; i++) DTAB[i] = Math.round(256 * (2 + 28 * Math.pow(i / 256, 2.5)));
// a soft step 0..256 to 0..255
const RAMP = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const v = i / 256;
  RAMP[i] = Math.round(v * v * (3 - 2 * v) * 255);
}
// the fin count in Q8 by the knob: 4.5 at 1 to 16 at 4, geometric
const NTAB = new Uint16Array(193);
for (let i = 0; i <= 192; i++) NTAB[i] = Math.round(256 * 4.5 * Math.pow(16 / 4.5, i / 192));

// weathering steel: the shaded face, what the sun adds to a face turned square to it, the highlight; the thickness side
const FA = [74, 46, 60], FD = [136, 60, 6], FH = [104, 112, 112];
const EA = [34, 20, 26], ED = [92, 40, 12];
// the wall and the floor in shade, and in sun low and high
const SHW = [92, 108, 150], SUW0 = [255, 164, 76], SUW1 = [255, 240, 184];
const SHF = [54, 62, 100], SUF0 = [230, 118, 52], SUF1 = [246, 186, 112];

// the beam: five rows of steel, lit on its face and dark under its lower lip
const BEAM = [150, 70, 44, 206, 100, 56, 236, 150, 96, 184, 84, 50, 60, 34, 36];

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

function newFam() {
  return { sd: new Int16Array(NT + 2), cov: new Uint8Array(NT + 2), col: new Uint8Array((NT + 2) * 3) };
}

function newState() {
  return {
    cSa1: 0xf9400000, cSa2: 0x67ae85b2, cSe1: 0x3c6ef372, cSe2: 0xa54ff53a, cB1: 0xc10e527f, cB2: 0x9b05688c,
    cW1: 0x1f83d9ab, cW2: 0x5be0cd19, cSc: 0x428a2f98, cBb1: 0xc1374491, cBb2: 0xb5c0fbcf, cBw1: 0xe9b5dba5,
    cBw2: 0x3956c25b,
    kv: [0, 2, 0, 0.06],
    fa: newFam(), fb: newFam(),
    rowLA: new Int32Array(H), rowVA: new Int32Array(H), rowLB: new Int32Array(H), rowVB: new Int32Array(H),
    kq: new Int32Array(H), rt: new Uint8Array(H), rowSH: new Int16Array(H * 3), rowDF: new Int16Array(H * 3),
    xcA: new Int32Array(W), xcB: new Int32Array(W),
  };
}

// One set of slats: fills the shadow table (signed distance) and the view table (cover and colour) along the set's direction.
function buildSet(fam, o) {
  const sd = fam.sd, cov = fam.cov, col = fam.col;
  sd.fill(MAXSD);
  cov.fill(0);
  const p = o.p, psi = o.psi, pmax = o.pen, sec = SECQ[psi & 1023];
  const kview = OFF + o.vmax;
  const m = Math.floor(((OFF + 2) * 256 + p - 1) / p);
  const iEnd = Math.floor(((NT - OFF + 2) * 256) / p) + 1;
  const w1 = o.cW1 >>> 22, w2 = o.cW2 >>> 22;
  const chord = o.chord, thick = o.thick;
  if (chord < 8) return;
  for (let i = -m; i <= iEnd; i++) {
    const pos = (((2 * i + 1) * p) >> 1) - 128;
    // the turn of this slat: the set's common swing, which follows the sun's angle halfway, a wave along the set, and its own wobble
    const sp = (pos * o.nuQ) >> o.shNu;
    let th = o.base + ((psi * 128) >> 8) + ((o.waveAmp * (3 * SIN[(w1 - sp) & 1023] + SIN[(w2 + ((sp * 7) >> 2)) & 1023])) >> 16);
    if (o.scAmp > 0) {
      const h = (Math.imul(i, 0x9e3779b1) ^ o.salt) >>> 0;
      const mul = 3 + ((h >>> 10) & 3);
      th += (o.scAmp * SIN[((h >>> 22) + (Math.imul(o.cSc, mul) >>> 22)) & 1023]) >> 14;
    }
    const al = (((th + 256) & 511) - 256); // the face towards the viewer, -90 to 90 degrees
    const ca = SIN[(al + 256) & 1023], sa = SIN[al & 1023];
    const Wf = (chord * ca) >> 14;
    const We = (thick * (sa < 0 ? -sa : sa)) >> 14;
    const Wt = Wf + We;
    // the shadow: its width along the sun's rays, laid at the slat's place
    const d = al - psi;
    const cd = SIN[(d + 256) & 1023], sdd = SIN[d & 1023];
    const ws = ((((chord * (cd < 0 ? -cd : cd)) >> 14) + ((thick * (sdd < 0 ? -sdd : sdd)) >> 14)) * sec) >> 8;
    {
      const a = pos - (ws >> 1), b = a + ws;
      let k0 = ((a - pmax) >> 8) + OFF, k1 = ((b + pmax) >> 8) + OFF + 1;
      if (k0 < 0) k0 = 0;
      if (k1 > NT - 1) k1 = NT - 1;
      for (let k = k0; k <= k1; k++) {
        const cq = (k - OFF) << 8;
        let dd;
        if (cq < a) dd = a - cq;
        else if (cq > b) dd = cq - b;
        else {
          const l = cq - a, r = b - cq;
          dd = -(l < r ? l : r);
        }
        if (dd > MAXSD) dd = MAXSD;
        else if (dd < -MAXSD) dd = -MAXSD;
        if (dd < sd[k]) sd[k] = dd;
      }
    }
    // the view: the slat as the viewer sees it, thickness on the side that turns towards the eye
    const vL = pos - (Wt >> 1), vR = vL + Wt;
    let k0 = (vL >> 8) + OFF - 1, k1 = (vR >> 8) + OFF + 1;
    if (k0 < OFF - 1) k0 = OFF - 1;
    if (k1 > kview) k1 = kview;
    if (k0 > k1) continue;
    const endLeft = al > 0;
    const faceL = endLeft ? vL + We : vL;
    let lamE = SIN[((endLeft ? d : -d) & 1023)];
    lamE = lamE < 0 ? 0 : lamE;
    const half = psi >> 1;
    for (let k = k0; k <= k1; k++) {
      const cq = (k - OFF) << 8;
      const l = cq - vL, r = vR - cq;
      let cv = (l < r ? l : r) + 128;
      if (cv <= 0) continue;
      if (cv > 255) cv = 255;
      if (cv < cov[k]) continue;
      cov[k] = cv;
      const n = k * 3;
      if (We > 0 && (endLeft ? cq < vL + We : cq > vR - We)) {
        col[n] = EA[0] + ((ED[0] * lamE) >> 14);
        col[n + 1] = EA[1] + ((ED[1] * lamE) >> 14);
        col[n + 2] = EA[2] + ((ED[2] * lamE) >> 14);
      } else {
        let u = Wf > 0 ? Math.floor(((cq - faceL) * 256) / Wf) : 128;
        u = u < 0 ? 0 : u > 255 ? 255 : u;
        const au = al + (((u - 128) * KAP) >> 8);
        let lam = SIN[(au - psi + 256) & 1023];
        lam = lam < 0 ? 0 : lam;
        const sp2 = SPEC[(au - half) & 1023];
        let v = FA[0] + ((FD[0] * lam) >> 14) + ((FH[0] * sp2) >> 14);
        col[n] = v > 255 ? 255 : v;
        v = FA[1] + ((FD[1] * lam) >> 14) + ((FH[1] * sp2) >> 14);
        col[n + 1] = v > 255 ? 255 : v;
        v = FA[2] + ((FD[2] * lam) >> 14) + ((FH[2] * sp2) >> 14);
        col[n + 2] = v > 255 ? 255 : v;
      }
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  st.kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const us = Math.round(dt * 1e6);
  st.cSa1 = (st.cSa1 + Math.imul(us, 29)) >>> 0;
  st.cSa2 = (st.cSa2 - Math.imul(us, 47)) >>> 0;
  st.cSe1 = (st.cSe1 + Math.imul(us, 37)) >>> 0;
  st.cSe2 = (st.cSe2 + Math.imul(us, 61)) >>> 0;
  st.cB1 = (st.cB1 + Math.imul(us, 71)) >>> 0;
  st.cB2 = (st.cB2 - Math.imul(us, 113)) >>> 0;
  st.cW1 = (st.cW1 + Math.imul(us, 479)) >>> 0;
  st.cW2 = (st.cW2 - Math.imul(us, 307)) >>> 0;
  st.cSc = (st.cSc + Math.imul(us, 211)) >>> 0;
  st.cBb1 = (st.cBb1 + Math.imul(us, 89)) >>> 0;
  st.cBb2 = (st.cBb2 - Math.imul(us, 53)) >>> 0;
  st.cBw1 = (st.cBw1 + Math.imul(us, 401)) >>> 0;
  st.cBw2 = (st.cBw2 - Math.imul(us, 257)) >>> 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st, kv = st.kv;

  // ---- the knobs, as integers
  const scrQ = 512 + clampi(Math.floor(kv[0] * 256 + 0.5), -256, 256);
  const beta = scrQ < 512 ? scrQ - 256 : 256; // how much of the blade layer has grown in
  const delta = scrQ > 512 ? scrQ - 512 : 0; // how far the layers have swung to the diagonal
  const NQ = NTAB[clampi(Math.floor((kv[1] - 1) * 64 + 0.5), 0, 192)];
  const rq = clampi(Math.floor(kv[2] * 1024 + 0.5), 0, 1024);
  const vq = clampi(Math.floor(kv[3] * 256 + 0.5), -256, 256);
  const Dq = DTAB[(vq + 256) >> 1]; // the depth in Q8 LED, 2 to 30, 7.6 at the opening

  // ---- the sun: its bearing and height in steps, and the wall's colour from its height
  const az = ((64 * SIN[st.cSa1 >>> 22] + 20 * SIN[st.cSa2 >>> 22]) >> 14) + 10;
  const el = 92 + ((36 * SIN[st.cSe1 >>> 22] + 10 * SIN[st.cSe2 >>> 22]) >> 14);
  const tq = TANQ[az & 1023]; // how far a ray moves across for each unit of depth
  let gq = (TANQ[el & 1023] * SECQ[az & 1023]) >> 8; // and down
  gq = gq > 410 ? 410 : gq;
  const eq = clampi(Math.floor(((el - 46) * 256) / 92), 0, 256);
  const suW = [0, 0, 0], suF = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    suW[c] = SUW0[c] + (((SUW1[c] - SUW0[c]) * eq) >> 8);
    suF[c] = SUF0[c] + (((SUF1[c] - SUF0[c]) * eq) >> 8);
  }

  // ---- the two sets of slats: direction, pitch, size, and the sun as they see it
  const gA = (delta * 128) >> 8;
  const CXA = SIN[(gA + 256) & 1023] >> 6, CYA = SIN[gA & 1023] >> 6;
  const gB = 256 + gA;
  const CXB = SIN[(gB + 256) & 1023] >> 6, CYB = SIN[gB & 1023] >> 6;
  const cOffA = CXA < 0 ? -63 * CXA : 0, cOffB = CXB < 0 ? -63 * CXB : 0;
  const tauA = clampi((tq * CXA - gq * CYA) >> 8, -486, 486);
  const tauB = clampi((tq * CXB - gq * CYB) >> 8, -486, 486);
  const nf2 = beta > 0;
  const pA = Math.floor(4194304 / NQ);
  const pB = (pA * (563 - ((delta * 307) >> 8))) >> 8;
  const thickA = Math.min(300, (pA * 77) >> 8);
  const penMax = 128 + ((Dq * 18) >> 8), penMin = 100;

  // ---- how the slats turn: the common swing, a wave along the set, a wobble of each one's own
  const cap = (NQ * 102) >> 8; // no more than a wave to every two and a half fins
  let nuQ = 102 + ((922 * Math.min(256, Math.floor((rq * 256) / 717))) >> 8);
  nuQ = nuQ > cap ? cap : nuQ;
  const waveAmp = (156 * RAMP[Math.min(256, Math.floor((rq * 256) / 123))]) >> 8;
  const scAmp = (250 * RAMP[clampi(Math.floor(((rq - 666) * 256) / 358), 0, 256)]) >> 8;
  const baseA = -75 + ((130 * FLAT[st.cB1 >>> 22] + 20 * SIN[st.cB2 >>> 22]) >> 14);
  const baseB = 75 - ((130 * FLAT[st.cBb1 >>> 22] + 20 * SIN[st.cBb2 >>> 22]) >> 14);
  const vmaxA = ((63 * (CXA < 0 ? -CXA : CXA) + 127 * CYA) >> 8) + (cOffA >> 8) + 3;
  const vmaxB = ((63 * (CXB < 0 ? -CXB : CXB) + 127 * CYB) >> 8) + (cOffB >> 8) + 3;
  const oA = {
    p: pA, chord: (pA * 168) >> 8, thick: thickA, psi: ATAN[tauA + 512], pen: penMax, vmax: Math.min(Math.floor(vmaxA), 146),
    base: baseA, waveAmp, nuQ, shNu: 12, cW1: st.cW1, cW2: st.cW2, scAmp, cSc: st.cSc, salt: 0,
  };
  buildSet(st.fa, oA);
  if (nf2) {
    const chB = (((pB * 128) >> 8) * beta) >> 8;
    const oB = {
      p: pB, chord: chB, thick: (thickA * beta) >> 8, psi: ATAN[tauB + 512], pen: penMax, vmax: Math.min(Math.floor(vmaxB), 146),
      base: baseB, waveAmp, nuQ, shNu: 13, cW1: st.cBw1, cW2: st.cBw2, scAmp, cSc: st.cSc, salt: 0x5bd1e995,
    };
    buildSet(st.fb, oB);
  }

  // ---- the rows: where each LED's ray from the sun crossed the screen, how soft its shadow, and what colour wall or floor it lands on
  const F = 6 + (Dq >> 9); // rows of floor
  const yW = H - F;
  const dxq = (Dq * tq) >> 8;
  const dgq = (Dq * gq) >> 8;
  const { rowLA, rowVA, rowLB, rowVB, kq, rt, rowSH, rowDF, xcA, xcB } = st;
  for (let y = 0; y < H; y++) {
    let shx, ys, pen, gy;
    if (y < yW) {
      shx = dxq;
      ys = ((y + F) << 8) - dgq;
      pen = penMax;
      gy = y >= yW - 2 ? 140 : 200 + Math.floor((56 * y) / yW);
    } else {
      const fr = Math.floor(((H - y) << 8) / F);
      shx = (dxq * fr) >> 8;
      ys = (127 << 8) - ((dgq * fr) >> 8);
      pen = penMin + (((penMax - penMin) * fr) >> 8);
      gy = 256;
    }
    const k = Math.floor(8388608 / pen);
    kq[y] = k;
    rt[y] = y < yW ? RAMP[clampi(128 + ((clampi(ys - (TB << 8), -1500, 1500) * k) >> 16), 0, 256)] : 255;
    rowLA[y] = ((shx * CXA + ys * CYA) >> 8) + cOffA + (OFF << 8);
    rowVA[y] = y * CYA + cOffA + (OFF << 8);
    rowLB[y] = ((shx * CXB + ys * CYB) >> 8) + cOffB + (OFF << 8);
    rowVB[y] = y * CYB + cOffB + (OFF << 8);
    const sh = y < yW ? SHW : SHF, s0 = y < yW ? suW : suF;
    for (let c = 0; c < 3; c++) {
      rowSH[y * 3 + c] = (sh[c] * gy) >> 8;
      rowDF[y * 3 + c] = (((s0[c] - sh[c]) * gy) >> 8);
    }
  }
  for (let x = 0; x < W; x++) {
    xcA[x] = x * CXA;
    xcB[x] = x * CXB;
  }

  // ---- the LEDs
  const sdA = st.fa.sd, covA = st.fa.cov, colA = st.fa.col;
  const sdB = st.fb.sd, covB = st.fb.cov, colB = st.fb.col;
  for (let y = 0; y < H; y++) {
    if (y < TB) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, BEAM[y * 3], BEAM[y * 3 + 1], BEAM[y * 3 + 2]);
      continue;
    }
    const lA = rowLA[y], vA = rowVA[y], lB = rowLB[y], vB = rowVB[y], q = kq[y], rty = rt[y];
    const sr = rowSH[y * 3], sg = rowSH[y * 3 + 1], sb = rowSH[y * 3 + 2];
    const dr = rowDF[y * 3], dg = rowDF[y * 3 + 1], db = rowDF[y * 3 + 2];
    for (let x = 0; x < W; x++) {
      let cc = xcA[x] + vA;
      let i = cc >> 8;
      const c0 = covA[i];
      const ca = c0 + (((covA[i + 1] - c0) * (cc & 255)) >> 8);
      let r, g, b;
      if (ca >= 255) {
        const n = ((cc + 128) >> 8) * 3;
        r = colA[n];
        g = colA[n + 1];
        b = colA[n + 2];
      } else {
        let cb = 0, ib = 0;
        if (nf2) {
          cc = xcB[x] + vB;
          ib = cc >> 8;
          const b0 = covB[ib];
          cb = b0 + (((covB[ib + 1] - b0) * (cc & 255)) >> 8);
        }
        if (cb >= 255) {
          const n = ((cc + 128) >> 8) * 3;
          r = colB[n];
          g = colB[n + 1];
          b = colB[n + 2];
        } else {
          cc = xcA[x] + lA;
          i = cc >> 8;
          let s0 = sdA[i];
          let u = 128 + (((s0 + (((sdA[i + 1] - s0) * (cc & 255)) >> 8)) * q) >> 16);
          let L = RAMP[u < 0 ? 0 : u > 256 ? 256 : u];
          if (nf2) {
            cc = xcB[x] + lB;
            i = cc >> 8;
            s0 = sdB[i];
            u = 128 + (((s0 + (((sdB[i + 1] - s0) * (cc & 255)) >> 8)) * q) >> 16);
            L = (L * RAMP[u < 0 ? 0 : u > 256 ? 256 : u]) >> 8;
          }
          if (rty < 255) L = (L * rty) >> 8;
          r = sr + ((dr * L) >> 8);
          g = sg + ((dg * L) >> 8);
          b = sb + ((db * L) >> 8);
          if (cb > 0) {
            cc = xcB[x] + vB;
            const n = ((cc + 128) >> 8) * 3;
            r += ((colB[n] - r) * cb) >> 8;
            g += ((colB[n + 1] - g) * cb) >> 8;
            b += ((colB[n + 2] - b) * cb) >> 8;
          }
        }
        if (ca > 0) {
          cc = xcA[x] + vA;
          const n = ((cc + 128) >> 8) * 3;
          r += ((colA[n] - r) * ca) >> 8;
          g += ((colA[n + 1] - g) * ca) >> 8;
          b += ((colA[n + 2] - b) * ca) >> 8;
        }
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
