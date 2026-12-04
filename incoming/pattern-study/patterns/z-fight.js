// ===== Patternflow pattern =====
// Title:   Z-Fight
// Family:  zbuffer
// Idea:    Two floors lie almost on top of each other under a wandering camera, and every LED asks a depth buffer of only a few bits which of the two is nearer, so the stairs of one floor cut across the stairs of the other in curved bands, teal where one wins, coral where the other does and cream where the two stairs tie.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: z-fighting, the flicker of two nearly coincident surfaces in a depth buffer, with the hyperbolic 1/z depth mapping and the linear W-buffer as its alternative (the names and the mappings from memory); the tilted floors, the wandering pivot, the swell on each floor and the drawing original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Bits=4..8, Near=0.5..4, Gap=0.2..1, Fold=0..1
//
// Knob 1: Bits. How many bits the depth buffer keeps, 4 to 8, rounded: 16 stairs at the opening 4 and 256 at 8. With few stairs the two floors fight in wide curved bands; with many each floor holds its own region and the fight shrinks to a thin seam where they cross.
// Knob 2: Near. The near plane, 0.5 to 4, opening 2: 0.095 to 0.76 times the camera's height. Raised, it clips the floor right in front of the camera and the stairs crowd into what is left.
// Knob 3: Gap. How far the two floors part, 0.2 to 1, opening 0.2. Each leans by a slope of 0.15 at 0.2 and 0.43 at 1, and the second floor is lifted above and sunk below the first by up to a fifth of the camera's height at 1, so a low Gap lays them nearly flat on each other and a high one cuts them into wedges.
// Knob 4: Fold. The depth mapping, 0 to 1, opening 0.06. At 0 the buffer is the usual 1/z one, fine near and coarse far; at 1 it is a straight line in z, which crowds the stairs towards the horizon and turns the near field into one wide tie. In between the two mappings are mixed.
//
// The picture. A deep teal floor and a coral floor, cream where their stairs tie, and a dark ground above the horizon. The camera slides and turns, each floor leans and turns its own way, and each carries two slow swells that bend the stairs. Light shading follows how a floor leans and how its swell faces a lamp that walks round. The clocks run from 33 s to 226 s a turn, none a multiple of another, so the picture never comes back the same.
//
// The buffer. Each LED looks along a ray, finds where it meets each floor and keeps w = 1/z in fixed point. A plane makes w affine in the LED, so it is stepped by adding, and the stairs of a plane without a swell are straight. The depth is cut to Bits bits; the smaller stair wins and equal stairs tie. Each floor also carries a slope error of its own, the interpolation a rasteriser would make, which is what staggers the ties. Where a stair is narrower than about four LED the edge blends towards the tie colour so it does not alias.
//
// The device twin, z-fight.h, draws the same frames: the swells are worked out at every eighth LED of a row and stepped between, the reciprocals come from a table of 1024 entries, and the clocks count microseconds, so nothing in a LED costs a division or a library call.

const W = 64;
const H = 128;

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// 2^24 / w for a w in Q14 by its top eleven bits: no division in the LED loop
const RC = new Uint32Array(1024);
for (let i = 0; i < 1024; i++) RC[i] = Math.floor(17179869184 / (1024 + i));
function rcp(w) {
  const e = 31 - Math.clz32(w);
  return RC[((w << (31 - e)) >>> 21) & 1023] >>> e;
}

// the colours: ground A, ground B, a tie, the dark beyond the far plane
const CA0 = [0, 124, 120], CA1 = [12, 104, 150];
const CB0 = [226, 82, 58], CB1 = [232, 70, 104];
const CX0 = [255, 236, 184], CX1 = [255, 226, 200];
const BG = [10, 8, 34];

const NONE = -0x40000000;

// a phase in 32-bit turns to a sine or cosine in Q14, interpolated between table steps
function sinq(ph) {
  const i = ph >>> 22, f = (ph >>> 6) & 0xffff;
  const a = SIN[i];
  return a + (((SIN[(i + 1) & 1023] - a) * f) >> 16);
}
const cosq = (ph) => sinq((ph + 0x40000000) >>> 0);

function newState() {
  return {
    cY1: 0x518095d2, cY2: 0x3d2a3b09, cP: 0xeefa88d4, cR: 0x8e605e23, cOx: 0x0e40ad26, cOz: 0xa36ae24d,
    cTA: 0x388c1f48, cTB: 0xfe0b3a07, cWa1: 0x46ceafba, cWa2: 0x581bfbd1, cWb1: 0x739902fc, cPa1: 0x5d00822b,
    cPa2: 0xdf85b18e, cPb1: 0x31d58b95, cEA: 0x7b7167f0, cEB: 0xd70ada8f, cOf: 0xd30806a2, cH: 0xcc4dd599,
    cPu: 0x7b6ec224, cPv: 0x97ed2733, cL: 0x451342f6, cCa: 0xf51d5ddd, cCb: 0x8ce7c598, cCx: 0x08c68c17,
    cMA: 0x78943a8a, cMB: 0x22c2e861, cSd1: 0x5a64664c, cSd2: 0xd1b66d3b, cSp1: 0x3cfb015e, cSp2: 0x79e77925,
    prevA: new Int32Array(W), prevB: new Int32Array(W),
    kv: [4, 2, 0.2, 0.06],
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [4, 2, 0.2, 0.06];
  st.kv = kv;
  const us = Math.round(dt * 1e6);
  st.cY1 = (st.cY1 + Math.imul(us, 61)) >>> 0;
  st.cY2 = (st.cY2 + Math.imul(us, 131)) >>> 0;
  st.cP = (st.cP + Math.imul(us, 53)) >>> 0;
  st.cR = (st.cR + Math.imul(us, 41)) >>> 0;
  st.cOx = (st.cOx + Math.imul(us, 101)) >>> 0;
  st.cOz = (st.cOz + Math.imul(us, 67)) >>> 0;
  st.cTA = (st.cTA + Math.imul(us, 57)) >>> 0;
  st.cTB = (st.cTB - Math.imul(us, 47)) >>> 0;
  st.cWa1 = (st.cWa1 + Math.imul(us, 29)) >>> 0;
  st.cWa2 = (st.cWa2 + Math.imul(us, 37)) >>> 0;
  st.cWb1 = (st.cWb1 - Math.imul(us, 31)) >>> 0;
  st.cPa1 = (st.cPa1 + Math.imul(us, 83)) >>> 0;
  st.cPa2 = (st.cPa2 - Math.imul(us, 71)) >>> 0;
  st.cPb1 = (st.cPb1 + Math.imul(us, 109)) >>> 0;
  st.cEA = (st.cEA + Math.imul(us, 23)) >>> 0;
  st.cEB = (st.cEB - Math.imul(us, 19)) >>> 0;
  st.cOf = (st.cOf + Math.imul(us, 21)) >>> 0;
  st.cH = (st.cH + Math.imul(us, 27)) >>> 0;
  st.cPu = (st.cPu + Math.imul(us, 49)) >>> 0;
  st.cPv = (st.cPv - Math.imul(us, 59)) >>> 0;
  st.cL = (st.cL + Math.imul(us, 25)) >>> 0;
  st.cCa = (st.cCa + Math.imul(us, 35)) >>> 0;
  st.cCb = (st.cCb - Math.imul(us, 45)) >>> 0;
  st.cCx = (st.cCx + Math.imul(us, 55)) >>> 0;
  st.cMA = (st.cMA + Math.imul(us, 33)) >>> 0;
  st.cMB = (st.cMB - Math.imul(us, 39)) >>> 0;
  st.cSd1 = (st.cSd1 + Math.imul(us, 17)) >>> 0;
  st.cSd2 = (st.cSd2 - Math.imul(us, 13)) >>> 0;
  st.cSp1 = (st.cSp1 + Math.imul(us, 73)) >>> 0;
  st.cSp2 = (st.cSp2 - Math.imul(us, 79)) >>> 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const kv = st.kv;

  // ---- the knobs, as integers
  let bits = Math.floor(kv[0] + 0.5);
  bits = bits < 4 ? 4 : bits > 8 ? 8 : bits;
  const S = 1 << bits;
  const nv = kv[1] < 0.5 ? 0.5 : kv[1] > 4 ? 4 : kv[1];
  const n12 = Math.floor(nv * 778 + 0.5); // near plane in Q12: 0.19 a step of the knob
  const gv = kv[2] < 0.2 ? 0.2 : kv[2] > 1 ? 1 : kv[2];
  const g12 = Math.floor(gv * 4096 + 0.5);
  const fv = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const f12 = Math.floor(fv * 4096 + 0.5);

  // ---- the colours drift slowly between two shades each, on clocks of their own
  const wa = (sinq(st.cCa) + 16384) >> 7, wb = (sinq(st.cCb) + 16384) >> 7, wx = (sinq(st.cCx) + 16384) >> 7;
  const CA = [CA0[0] + (((CA1[0] - CA0[0]) * wa) >> 8), CA0[1] + (((CA1[1] - CA0[1]) * wa) >> 8), CA0[2] + (((CA1[2] - CA0[2]) * wa) >> 8)];
  const CB = [CB0[0] + (((CB1[0] - CB0[0]) * wb) >> 8), CB0[1] + (((CB1[1] - CB0[1]) * wb) >> 8), CB0[2] + (((CB1[2] - CB0[2]) * wb) >> 8)];
  const CX = [CX0[0] + (((CX1[0] - CX0[0]) * wx) >> 8), CX0[1] + (((CX1[1] - CX0[1]) * wx) >> 8), CX0[2] + (((CX1[2] - CX0[2]) * wx) >> 8)];

  // ---- the depth buffer. w = 1/z in Q14 runs from 1/far to 1/near. The standard mapping is a straight line
  // in w (fine near, coarse far); the other is a straight line in z itself, which crowds the steps towards
  // the horizon. Fold slides between the two.
  const WLO = 273; // 1 / 60
  const WHI = Math.floor(67108864 / n12); // 1 / near, Q14
  const NT = n12 >> 2; // near in Q10
  const KL = Math.floor((S * 16384 * 4096) / (245760 - n12));
  // d = (1 - Fold) * the straight line in w + Fold * the straight line in z, each share folded into its constants
  const CS = ((S << 8) * (4096 - f12)) >> 12;
  const BH = (Math.floor((S * 256 * 16384) / WHI) * (4096 - f12)) >> 12;
  const KF = (KL * f12) >> 12;

  // ---- the camera
  const yaw = (Math.imul(sinq(st.cY1), 37550) + Math.imul(sinq(st.cY2), 18775)) >>> 0;
  const pit = (581030484 + Math.imul(sinq(st.cP), 5841)) >>> 0;
  const rol = Math.imul(sinq(st.cR), 4172) >>> 0;
  const ox6 = (sinq(st.cOx) * 160) >> 14;
  const oz6 = (sinq(st.cOz) * 96) >> 14;
  const cy = cosq(yaw), sy = sinq(yaw), cp = cosq(pit), sp = sinq(pit), cr = cosq(rol), sr = sinq(rol);
  const fx = (sy * cp) >> 14, fz = (cy * cp) >> 14; // forward, y is -sp
  const r0x = cy, r0z = -sy;
  const u0x = (sp * sy) >> 14, u0y = cp, u0z = (sp * cy) >> 14;
  // right and up, with y turned about so that a downward ray has a positive y
  const rtx = (r0x * cr + u0x * sr) >> 14, rty = -((u0y * sr) >> 14), rtz = (r0z * cr + u0z * sr) >> 14;
  const upx = (-r0x * sr + u0x * cr) >> 14, upy = -((u0y * cr) >> 14), upz = (-r0z * sr + u0z * cr) >> 14;
  // a ray in Q20: forward plus u right minus v up, u and v in 1/124 of a LED pitch, two to a LED
  const hXx = ((rtx * 64) / 124) | 0, hXy = ((rty * 64) / 124) | 0, hXz = ((rtz * 64) / 124) | 0;
  const hYx = ((upx * 64) / 124) | 0, hYy = ((upy * 64) / 124) | 0, hYz = ((upz * 64) / 124) | 0;
  const rx0 = (fx << 6) - 63 * hXx + 127 * hYx;
  const ry0 = (sp << 6) - 63 * hXy + 127 * hYy;
  const rz0 = (fz << 6) - 63 * hXz + 127 * hYz;

  // ---- the two planes, each through the point the panel's middle looks at, tilted its own way
  const tlA = (3600 * (12288 + (sinq(st.cMA) >> 2))) >> 14;
  const tlD = ((100 + ((((5800 * g12) >> 12) * g12) >> 12)) * (12288 + (sinq(st.cMB) >> 2))) >> 14;
  const oh = 16384 + (sinq(st.cH) >> 2); // the camera's height, 0.75 to 1.25
  const sxA = (tlA * cosq(st.cTA)) >> 14, szA = (tlA * sinq(st.cTA)) >> 14;
  const sxB = sxA + ((tlD * cosq(st.cTB)) >> 14), szB = szA + ((tlD * sinq(st.cTB)) >> 14);
  const kg = 900 + ((((g12 * g12) >> 12) * 3) >> 2); // how much of the second floor's own swell shows: a fifth of it at Gap 0.2, nearly all at 1
  const cB = (((((g12 * g12) >> 12) * 3277) >> 12) * sinq(st.cOf)) >> 14;
  // the point where the planes cross at Gap 0 wanders over the panel: the ray through it, in Q14
  const pu = (sinq(st.cPu) * 6554) >> 14, pv = (sinq(st.cPv) * 14000) >> 14;
  const pfx = fx + ((pu * rtx) >> 14) - ((pv * upx) >> 14);
  const pfz = fz + ((pu * rtz) >> 14) - ((pv * upz) >> 14);
  let pfy = sp + ((pu * rty) >> 14) - ((pv * upy) >> 14);
  pfy = pfy < 3277 ? 3277 : pfy;
  const tc = Math.floor((oh * 16384) / pfy);
  let nA = oh + ((tc * ((sxA * pfx + szA * pfz) >> 14)) >> 14);
  let nB = oh - cB + ((tc * ((sxB * pfx + szB * pfz) >> 14)) >> 14);
  nA = nA < 6554 ? 6554 : nA;
  nB = nB < 6554 ? 6554 : nB;
  const invA = Math.floor(268435456 / nA), invB = Math.floor(268435456 / nB);
  // D = downward y plus the tilt dotted with the ray's flat part; affine in the LED
  const dAx = 2 * hXy + ((sxA * 2 * hXx + szA * 2 * hXz) >> 14);
  const dBx = 2 * hXy + ((sxB * 2 * hXx + szB * 2 * hXz) >> 14);
  const dAy = -2 * hYy + ((sxA * -2 * hYx + szA * -2 * hYz) >> 14);
  const dBy = -2 * hYy + ((sxB * -2 * hYx + szB * -2 * hYz) >> 14);
  const rowDA = ry0 + ((sxA * (rx0 >> 6) + szA * (rz0 >> 6)) >> 8);
  const rowDB = ry0 + ((sxB * (rx0 >> 6) + szB * (rz0 >> 6)) >> 8);
  // w is D over N, affine in the LED as well: kept in Q22 and stepped by adding
  const dWAx = Math.floor((dAx * invA) / 4096), dWBx = Math.floor((dBx * invB) / 4096);
  const dWAy = Math.floor((dAy * invA) / 4096), dWBy = Math.floor((dBy * invB) / 4096);
  let rowWA = Math.floor((rowDA * invA) / 4096), rowWB = Math.floor((rowDB * invB) / 4096);

  // ---- the swell: two waves on the ground both floors share and one more on the second floor, each running its own way
  const kA1x = (66560 * cosq(st.cWa1)) >> 14, kA1z = (66560 * sinq(st.cWa1)) >> 14;
  const kA2x = (38400 * cosq(st.cWa2)) >> 14, kA2z = (38400 * sinq(st.cWa2)) >> 14;
  const kB1x = (53760 * cosq(st.cWb1)) >> 14, kB1z = (53760 * sinq(st.cWb1)) >> 14;
  const oA1 = st.cPa1 >>> 22, oA2 = st.cPa2 >>> 22, oB1 = st.cPb1 >>> 22;
  // a lamp low over the floor that walks round: how steeply each swell climbs towards it, and how the planes themselves lean to it
  const LX = (cosq(st.cL) * 9830) >> 14, LZ = (sinq(st.cL) * 9830) >> 14;
  const lA1 = (kA1x * LX + kA1z * LZ) >> 14, lA2 = (kA2x * LX + kA2z * LZ) >> 14;
  const tdA = 236 - (((sxA * LX + szA * LZ) >> 14) >> 6), tdB = 236 - (((sxB * LX + szB * LZ) >> 14) >> 6);
  // broad soft shadows drifting over both floors: two long waves of light, the same on either floor
  const kS1x = (26000 * cosq(st.cSd1)) >> 14, kS1z = (26000 * sinq(st.cSd1)) >> 14;
  const kS2x = (17000 * cosq(st.cSd2)) >> 14, kS2z = (17000 * sinq(st.cSd2)) >> 14;
  const oS1 = st.cSp1 >>> 22, oS2 = st.cSp2 >>> 22;

  // what the swell does to w (a factor of 1 + g) and what the light does to the colour (u), worked out at every eighth
  // LED of a row and stepped between: far off the swells are finer than a LED, so they fade out between 5 and 16 units
  let gA = 0, gB = 0, uA = 0, uB = 0;
  const lattice = (rx, ry, rz, WpA, WpB) => {
    gA = 0; gB = 0; uA = 0; uB = 0;
    if ((ry >> 6) < 256) return;
    const Wm = WpA >= 256 ? WpA : WpB;
    let far = (Wm - 400) >> 2; // the shadows thin out beyond 40 units
    if (far <= 0) return;
    far = far > 256 ? 256 : far;
    const tw = rcp(Wm); // where the ray meets plane A (plane B where A is out of reach), in Q6
    const X6 = ox6 + ((tw * (rx >> 6)) >> 18), Z6 = oz6 + ((tw * (rz >> 6)) >> 18);
    const ps1 = ((X6 * kS1x + Z6 * kS1z) >> 14) + oS1, ps2 = ((X6 * kS2x + Z6 * kS2z) >> 14) + oS2;
    const sd = (34 + (((SIN[ps1 & 1023] + (SIN[ps2 & 1023] >> 1)) * 22) >> 14)) * far >> 8;
    uA = sd; uB = sd;
    let fade = (Wm - 1000) >> 3;
    if (fade <= 0) return;
    fade = fade > 256 ? 256 : fade;
    const pa1 = ((X6 * kA1x + Z6 * kA1z) >> 14) + oA1;
    const pa2 = ((X6 * kA2x + Z6 * kA2z) >> 14) + oA2;
    const pb1 = ((X6 * kB1x + Z6 * kB1z) >> 14) + oB1;
    // both floors are the same swelling ground, the second with a swell of its own that Gap lets grow
    const hA = (((SIN[pa1 & 1023] + ((SIN[pa2 & 1023] * 9830) >> 14)) * 2600) >> 14) * fade >> 8;
    const hB = hA + ((((((SIN[pb1 & 1023] * 2600) >> 14) * fade >> 8) * kg) >> 12));
    gA = hA + ((hA * hA) >> 14);
    gB = hB + ((hB * hB) >> 14);
    // how lit the ground is: the slope of its swell towards the lamp
    const sl = (((((SIN[(pa1 + 256) & 1023] * lA1) >> 14) + (((SIN[(pa2 + 256) & 1023] * lA2) >> 14) * 9830 >> 14)) * fade >> 8) >> 9);
    uA += sl;
    uB += sl;
  };

  // ---- what each plane's interpolation gets wrong: a slope of its own
  const exA = sinq(st.cEA) >> 3, eyA = sinq((st.cEA * 3) >>> 0) >> 4;
  const exB = sinq(st.cEB) >> 3, eyB = sinq((st.cEB * 3) >>> 0) >> 4;

  const prevA = st.prevA, prevB = st.prevB;
  let rowRx = rx0, rowRy = ry0, rowRz = rz0;

  for (let y = 0; y < H; y++) {
    let rx = rowRx, ry = rowRy, rz = rowRz, WA = rowWA, WB = rowWB;
    let eA = (y - 64) * eyA - 32 * exA, eB = (y - 64) * eyB - 32 * exB;
    let leftA = NONE, leftB = NONE;
    lattice(rx, ry, rz, WA >> 8, WB >> 8);
    let g0A = gA, g0B = gB, u0A = uA, u0B = uB;
    for (let blk = 0; blk < 8; blk++) {
      const rxN = rx + 16 * hXx, rzN = rz + 16 * hXz;
      lattice(rxN, ry + 16 * hXy, rzN, (WA + 8 * dWAx) >> 8, (WB + 8 * dWBx) >> 8);
      const dgA = gA - g0A, dgB = gB - g0B, duA = uA - u0A, duB = uB - u0B;
      let gAq = g0A << 3, gBq = g0B << 3, uAq = u0A << 3, uBq = u0B << 3;
      g0A = gA; g0B = gB; u0A = uA; u0B = uB;
      for (let i = 0; i < 8; i++) {
        const x = blk * 8 + i;
        let r = BG[0], g = BG[1], b = BG[2];
        let aA = NONE, aB = NONE;
        if ((ry >> 6) >= 256) {
          const WpA = WA >> 8, WpB = WB >> 8;
          const WA2 = WpA + ((WpA * (gAq >> 3)) >> 14);
          const WB2 = WpB + ((WpB * (gBq >> 3)) >> 14);
          if (WA2 >= WLO && WA2 <= WHI) {
            let d = CS - ((WA2 * BH) >> 14);
            if (KF > 0) d += (((rcp(WA2) - NT) >> 2) * KF) >> 14;
            aA = d + (eA >> 8);
          }
          if (WB2 >= WLO && WB2 <= WHI) {
            let d = CS - ((WB2 * BH) >> 14);
            if (KF > 0) d += (((rcp(WB2) - NT) >> 2) * KF) >> 14;
            aB = d + (eB >> 8);
          }
          if (aA !== NONE || aB !== NONE) {
            // how lit each surface is: the plane's lean minus the slope of its swell
            let shA = 236, shB = 236;
            if (aA !== NONE) { shA = tdA - (uAq >> 3); shA = shA < 150 ? 150 : shA > 256 ? 256 : shA; }
            if (aB !== NONE) { shB = tdB - (uBq >> 3); shB = shB < 150 ? 150 : shB > 256 ? 256 : shB; }
            let sh;
            if (aB === NONE || (aA !== NONE && (aA >> 8) < (aB >> 8))) { r = CA[0]; g = CA[1]; b = CA[2]; sh = shA; }
            else if (aA === NONE || (aB >> 8) < (aA >> 8)) { r = CB[0]; g = CB[1]; b = CB[2]; sh = shB; }
            else { r = CX[0]; g = CX[1]; b = CX[2]; sh = (shA + shB) >> 1; }
            if (aA !== NONE && aB !== NONE) {
              // where a stair is narrower than a few LED the stripes alias: blend towards the tie colour by how near the other stair is
              let gr = 0;
              if (leftA !== NONE) { const q = aA - leftA; gr = q < 0 ? -q : q; }
              if (prevA[x] !== NONE) { const q = aA - prevA[x]; const p = q < 0 ? -q : q; gr = p > gr ? p : gr; }
              if (leftB !== NONE) { const q = aB - leftB; const p = q < 0 ? -q : q; gr = p > gr ? p : gr; }
              if (prevB[x] !== NONE) { const q = aB - prevB[x]; const p = q < 0 ? -q : q; gr = p > gr ? p : gr; }
              let m = ((gr - 56) * 667) >> 8;
              m = m < 0 ? 0 : m > 256 ? 256 : m;
              if (m > 0) {
                const dl = aB - aA;
                let s = dl < 0 ? -dl : dl;
                s = s > 256 ? 256 : s;
                const sw = dl > 0 ? shA : shB;
                const shT = (shA + shB) >> 1;
                const r2 = CX[0] + ((s * ((dl > 0 ? CA[0] : CB[0]) - CX[0])) >> 8);
                const g2 = CX[1] + ((s * ((dl > 0 ? CA[1] : CB[1]) - CX[1])) >> 8);
                const b2 = CX[2] + ((s * ((dl > 0 ? CA[2] : CB[2]) - CX[2])) >> 8);
                r += (m * (r2 - r)) >> 8;
                g += (m * (g2 - g)) >> 8;
                b += (m * (b2 - b)) >> 8;
                sh += (m * (shT + ((s * (sw - shT)) >> 8) - sh)) >> 8;
              }
            }
            r = (r * sh) >> 8;
            g = (g * sh) >> 8;
            b = (b * sh) >> 8;
          }
        }
        prevA[x] = aA;
        prevB[x] = aB;
        leftA = aA;
        leftB = aB;
        display.setPixel(x, y, r, g, b);
        ry += 2 * hXy;
        WA += dWAx;
        WB += dWBx;
        eA += exA;
        eB += exB;
        gAq += dgA; gBq += dgB; uAq += duA; uBq += duB;
      }
      rx = rxN;
      rz = rzN;
    }
    rowRx -= 2 * hYx;
    rowRy -= 2 * hYy;
    rowRz -= 2 * hYz;
    rowWA += dWAy;
    rowWB += dWBy;
  }
}
